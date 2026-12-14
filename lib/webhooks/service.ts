// Webhooks: a platform calls an address of ours to say something happened. The address holds a long random token; only its hash is stored (a copy of the
// database can't be used to call it), and the whole address is shown once, when it is made. Each call is kept exactly as received, for 30 days, so a real
// payload can be read before anything is built on it. Proship tracking events are also applied to their parcel (apply-proship.ts).
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { AccessError } from "@/lib/access/errors";
import type { CurrentUser } from "@/lib/access/current-user";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { allow } from "@/lib/rate-limit";
import { applyProshipEvent } from "./apply-proship";

/** The platforms that may call. Proship is Prozo's own shipping tool, so one address serves both. */
export const WEBHOOK_SOURCES = { prozo: "Prozo and Proship" } as const;
export type WebhookSource = keyof typeof WEBHOOK_SOURCES;
export const isWebhookSource = (value: unknown): value is WebhookSource => typeof value === "string" && Object.prototype.hasOwnProperty.call(WEBHOOK_SOURCES, value);

export const MAX_BODY_BYTES = 256 * 1024;
export const KEEP_DAYS = 30;
const CALLS_PER_MINUTE = 300;

export type WebhookActor = Pick<CurrentUser, "id" | "businessId" | "permissions">;
const need = (actor: WebhookActor) => {
  if (!actor.permissions.includes("admin.users")) throw new AccessError(403, "Your role can't manage webhooks. Ask an Owner or an Admin.");
};

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Makes this brand's address for a platform, or a new one (the old address stops working at once). The token is returned here and nowhere else. */
export async function createEndpoint(actor: WebhookActor, source: unknown): Promise<{ token: string }> {
  need(actor);
  if (!isWebhookSource(source)) throw new AccessError(400, "That platform can't call the app.");
  const token = randomBytes(32).toString("base64url");
  const data = { tokenHash: hash(token), tokenHint: token.slice(-4), active: true, lastReceivedAt: null };
  const existing = await db.webhookEndpoint.findUnique({ where: { businessId_source: { businessId: actor.businessId, source } } });
  if (existing) await db.webhookEndpoint.update({ where: { id: existing.id }, data });
  else await db.webhookEndpoint.create({ data: { businessId: actor.businessId, source, ...data } });
  await recordAudit(db, { userId: actor.id, businessId: actor.businessId, action: existing ? "webhook.rotated" : "webhook.created", entity: "webhook", entityId: source });
  return { token };
}

export async function setEndpointActive(actor: WebhookActor, source: unknown, active: boolean): Promise<void> {
  need(actor);
  if (!isWebhookSource(source)) throw new AccessError(400, "That platform can't call the app.");
  await db.webhookEndpoint.updateMany({ where: { businessId: actor.businessId, source }, data: { active } });
  await recordAudit(db, { userId: actor.id, businessId: actor.businessId, action: active ? "webhook.resumed" : "webhook.paused", entity: "webhook", entityId: source });
}

export type EndpointRow = { source: WebhookSource; label: string; hint: string; active: boolean; createdAt: string; lastReceivedAt: string | null; eventsKept: number };
export type EventRow = { id: string; source: WebhookSource; receivedAt: string; contentType: string | null; userAgent: string | null; headerNames: string[]; body: string; bodySize: number };

export async function listEndpoints(actor: WebhookActor): Promise<EndpointRow[]> {
  need(actor);
  const rows = await db.webhookEndpoint.findMany({ where: { businessId: actor.businessId }, include: { _count: { select: { events: true } } }, orderBy: { source: "asc" } });
  return rows.flatMap((r) =>
    isWebhookSource(r.source)
      ? [{ source: r.source, label: WEBHOOK_SOURCES[r.source], hint: r.tokenHint, active: r.active, createdAt: r.createdAt.toISOString(), lastReceivedAt: r.lastReceivedAt?.toISOString() ?? null, eventsKept: r._count.events }]
      : [],
  );
}

export async function listEvents(actor: WebhookActor, limit = 20): Promise<EventRow[]> {
  need(actor);
  const rows = await db.webhookEvent.findMany({ where: { businessId: actor.businessId }, orderBy: { receivedAt: "desc" }, take: limit });
  return rows.flatMap((r) =>
    isWebhookSource(r.source)
      ? [{ id: r.id, source: r.source, receivedAt: r.receivedAt.toISOString(), contentType: r.contentType, userAgent: r.userAgent, headerNames: r.headerNames ? r.headerNames.split(",") : [], body: r.body, bodySize: r.bodySize }]
      : [],
  );
}

export async function clearEvents(actor: WebhookActor): Promise<number> {
  need(actor);
  const { count } = await db.webhookEvent.deleteMany({ where: { businessId: actor.businessId } });
  await recordAudit(db, { userId: actor.id, businessId: actor.businessId, action: "webhook.cleared", entity: "webhook", entityId: "events", after: { removed: count } });
  return count;
}

export type ReceiveResult = { ok: true } | { ok: false; status: 404 | 413 | 429; error: string };

/**
 * A call from a platform. Anything that isn't a known, active address for this platform gets the same "not found", so a wrong guess learns nothing. The
 * body is stored as text exactly as sent (it may not be JSON), its header NAMES are kept and their values are not.
 */
export async function receive(input: { source: string; token: string; contentType: string | null; userAgent: string | null; headerNames: string[]; body: string }, now: Date = new Date()): Promise<ReceiveResult> {
  const notFound = { ok: false, status: 404, error: "Not found." } as const;
  if (!isWebhookSource(input.source) || input.token.length < 20 || input.token.length > 200) return notFound;
  const endpoint = await db.webhookEndpoint.findUnique({ where: { tokenHash: hash(input.token) } });
  if (!endpoint || !endpoint.active || endpoint.source !== input.source || !same(endpoint.tokenHash, hash(input.token))) return notFound;
  if (!allow(`webhook:${endpoint.id}`, CALLS_PER_MINUTE, 60_000)) return { ok: false, status: 429, error: "Too many calls." };
  const size = Buffer.byteLength(input.body);
  if (size > MAX_BODY_BYTES) return { ok: false, status: 413, error: "Too large." };
  await db.$transaction([
    db.webhookEvent.create({
      data: { businessId: endpoint.businessId, endpointId: endpoint.id, source: endpoint.source, receivedAt: now, contentType: input.contentType?.slice(0, 120) ?? null, userAgent: input.userAgent?.slice(0, 200) ?? null, headerNames: input.headerNames.slice(0, 60).join(",").slice(0, 2000), body: input.body, bodySize: size },
    }),
    db.webhookEndpoint.update({ where: { id: endpoint.id }, data: { lastReceivedAt: now } }),
    // Kept for 30 days, then gone: a payload can hold a buyer's name or phone.
    db.webhookEvent.deleteMany({ where: { businessId: endpoint.businessId, receivedAt: { lt: new Date(now.getTime() - KEEP_DAYS * 86_400_000) } } }),
  ]);
  // The call is kept either way; applying it to a parcel is best effort, so a payload we can't use never makes Proship think the call failed (and retry).
  try {
    await applyProshipEvent(endpoint.businessId, input.body);
  } catch (error) {
    console.error("Applying a Proship event failed", error);
  }
  return { ok: true };
}
