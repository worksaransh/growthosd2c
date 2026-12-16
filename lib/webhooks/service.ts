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

/**
 * The kinds of address a brand can make, as many of each as it likes. Proship is Prozo's own shipping tool, so one kind serves both, and its tracking events
 * are applied to their parcel. The others are stored exactly as they arrive, so a real payload can be read before anything is built on it.
 */
export const WEBHOOK_SOURCES = {
  prozo: "Prozo and Proship",
  gokwik: "GoKwik",
  payu: "PayU",
  shopify: "Shopify",
  meta: "Meta (leads and ads)",
  custom: "Anything else",
} as const;
export type WebhookSource = keyof typeof WEBHOOK_SOURCES;
export const isWebhookSource = (value: unknown): value is WebhookSource => typeof value === "string" && Object.prototype.hasOwnProperty.call(WEBHOOK_SOURCES, value);

/** Whether a kind of address is also applied to the app's data (not only stored). */
export const APPLIED_SOURCES: readonly string[] = ["prozo"];
export const MAX_AT_ONCE = 10;
export const MAX_PER_BRAND = 50;

export const MAX_BODY_BYTES = 256 * 1024;
export const KEEP_DAYS = 30;
const CALLS_PER_MINUTE = 300;

export type WebhookActor = Pick<CurrentUser, "id" | "businessId" | "permissions">;
const need = (actor: WebhookActor) => {
  if (!actor.permissions.includes("admin.users")) throw new AccessError(403, "Your role can't manage webhooks. Ask an Owner or an Admin.");
};

const hash = (token: string) => createHash("sha256").update(token).digest("hex");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export type NewAddress = { id: string; source: WebhookSource; name: string; token: string };

const cleanName = (value: unknown, source: WebhookSource): string => {
  const text = typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, 60) : "";
  return text || WEBHOOK_SOURCES[source];
};

/**
 * Makes new addresses (one, or up to ten at once, for the same or different platforms), each with its own name and token. The tokens are returned here and
 * nowhere else: only their hashes are kept.
 */
export async function createEndpoints(actor: WebhookActor, items: unknown): Promise<NewAddress[]> {
  need(actor);
  if (!Array.isArray(items) || items.length === 0) throw new AccessError(400, "Choose at least one address to make.");
  if (items.length > MAX_AT_ONCE) throw new AccessError(400, `Make at most ${MAX_AT_ONCE} at a time.`);
  const wanted = items.map((item) => {
    const i = (item ?? {}) as { source?: unknown; name?: unknown };
    if (!isWebhookSource(i.source)) throw new AccessError(400, "That platform can't call the app.");
    return { source: i.source, name: cleanName(i.name, i.source) };
  });
  const existing = await db.webhookEndpoint.count({ where: { businessId: actor.businessId } });
  if (existing + wanted.length > MAX_PER_BRAND) throw new AccessError(400, `A brand can have at most ${MAX_PER_BRAND} addresses. Delete ones you don't use.`);
  const made: NewAddress[] = [];
  await db.$transaction(async (tx) => {
    for (const w of wanted) {
      const token = randomBytes(32).toString("base64url");
      const row = await tx.webhookEndpoint.create({ data: { businessId: actor.businessId, source: w.source, name: w.name, tokenHash: hash(token), tokenHint: token.slice(-4) } });
      made.push({ id: row.id, source: w.source, name: w.name, token });
      await recordAudit(tx, { userId: actor.id, businessId: actor.businessId, action: "webhook.created", entity: "webhook", entityId: row.id, after: { source: w.source, name: w.name } });
    }
  });
  return made;
}

/** A new token for one address; the old one stops working at once. */
export async function rotateEndpoint(actor: WebhookActor, id: unknown): Promise<{ token: string }> {
  need(actor);
  const row = typeof id === "string" ? await db.webhookEndpoint.findFirst({ where: { id, businessId: actor.businessId } }) : null;
  if (!row) throw new AccessError(404, "That address isn't in this brand.");
  const token = randomBytes(32).toString("base64url");
  await db.webhookEndpoint.update({ where: { id: row.id }, data: { tokenHash: hash(token), tokenHint: token.slice(-4), active: true, lastReceivedAt: null } });
  await recordAudit(db, { userId: actor.id, businessId: actor.businessId, action: "webhook.rotated", entity: "webhook", entityId: row.id });
  return { token };
}

export async function setEndpointActive(actor: WebhookActor, id: unknown, active: boolean): Promise<void> {
  need(actor);
  if (typeof id !== "string") throw new AccessError(400, "Choose an address.");
  const { count } = await db.webhookEndpoint.updateMany({ where: { id, businessId: actor.businessId }, data: { active } });
  if (count === 0) throw new AccessError(404, "That address isn't in this brand.");
  await recordAudit(db, { userId: actor.id, businessId: actor.businessId, action: active ? "webhook.resumed" : "webhook.paused", entity: "webhook", entityId: id });
}

/** Removes an address and the calls it received. */
export async function deleteEndpoint(actor: WebhookActor, id: unknown): Promise<void> {
  need(actor);
  if (typeof id !== "string") throw new AccessError(400, "Choose an address.");
  const { count } = await db.webhookEndpoint.deleteMany({ where: { id, businessId: actor.businessId } });
  if (count === 0) throw new AccessError(404, "That address isn't in this brand.");
  await recordAudit(db, { userId: actor.id, businessId: actor.businessId, action: "webhook.deleted", entity: "webhook", entityId: id });
}

export type EndpointRow = { id: string; name: string; source: WebhookSource; label: string; applied: boolean; hint: string; active: boolean; createdAt: string; lastReceivedAt: string | null; eventsKept: number };
export type EventRow = { id: string; endpointName: string; source: WebhookSource; receivedAt: string; contentType: string | null; userAgent: string | null; headerNames: string[]; body: string; bodySize: number };

export async function listEndpoints(actor: WebhookActor): Promise<EndpointRow[]> {
  need(actor);
  const rows = await db.webhookEndpoint.findMany({ where: { businessId: actor.businessId }, include: { _count: { select: { events: true } } }, orderBy: [{ source: "asc" }, { createdAt: "asc" }] });
  return rows.flatMap((r) =>
    isWebhookSource(r.source)
      ? [{ id: r.id, name: r.name || WEBHOOK_SOURCES[r.source], source: r.source, label: WEBHOOK_SOURCES[r.source], applied: APPLIED_SOURCES.includes(r.source), hint: r.tokenHint, active: r.active, createdAt: r.createdAt.toISOString(), lastReceivedAt: r.lastReceivedAt?.toISOString() ?? null, eventsKept: r._count.events }]
      : [],
  );
}

export async function listEvents(actor: WebhookActor, limit = 20): Promise<EventRow[]> {
  need(actor);
  const rows = await db.webhookEvent.findMany({ where: { businessId: actor.businessId }, orderBy: { receivedAt: "desc" }, take: limit, include: { endpoint: { select: { name: true } } } });
  return rows.flatMap((r) =>
    isWebhookSource(r.source)
      ? [{ id: r.id, endpointName: r.endpoint.name || WEBHOOK_SOURCES[r.source], source: r.source, receivedAt: r.receivedAt.toISOString(), contentType: r.contentType, userAgent: r.userAgent, headerNames: r.headerNames ? r.headerNames.split(",") : [], body: r.body, bodySize: r.bodySize }]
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
  if (APPLIED_SOURCES.includes(endpoint.source)) {
    try {
      await applyProshipEvent(endpoint.businessId, input.body);
    } catch (error) {
      console.error("Applying a Proship event failed", error);
    }
  }
  return { ok: true };
}
