// The sales team's side of the call list: value tiers, who is assigned what, and how each caller and hour of the day is doing.
// Pure functions first (tested without a database), then the queries.
import { AccessError } from "@/lib/access/errors";
import type { CurrentUser } from "@/lib/access/current-user";
import { hasAccess, resolvePermissions } from "@/lib/access/permissions";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { leadBoard } from "./leads";
export { TIER_LABEL, tierCuts, tierFor, type Tier, type TierCuts } from "./tiers";

// ── Call statistics ─────────────────────────────────────────────────────────────
/** A call "connected" when a person answered and said something: anything except no answer and wrong number. */
export const CONNECTED = ["interested", "callback", "not_interested", "do_not_call"] as const;
export const isConnected = (status: string): boolean => (CONNECTED as readonly string[]).includes(status);

export type Activity = { userId: string | null; status: string; at: Date };
export type CallerStats = { userId: string | null; calls: number; connected: number; interested: number; connectRate: number | null };
export type HourStats = { hour: number; calls: number; connected: number; connectRate: number | null };

const rate = (n: number, d: number): number | null => (d > 0 ? n / d : null);
const istHourOf = (d: Date): number => Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(d));

export function callStats(activities: readonly Activity[]): { byCaller: CallerStats[]; byHour: HourStats[] } {
  const callers = new Map<string | null, CallerStats>();
  const hours = new Map<number, HourStats>();
  for (const a of activities) {
    const c = callers.get(a.userId) ?? { userId: a.userId, calls: 0, connected: 0, interested: 0, connectRate: null };
    c.calls += 1;
    if (isConnected(a.status)) c.connected += 1;
    if (a.status === "interested") c.interested += 1;
    callers.set(a.userId, c);
    const h = istHourOf(a.at);
    const hs = hours.get(h) ?? { hour: h, calls: 0, connected: 0, connectRate: null };
    hs.calls += 1;
    if (isConnected(a.status)) hs.connected += 1;
    hours.set(h, hs);
  }
  const byCaller = [...callers.values()].map((c) => ({ ...c, connectRate: rate(c.connected, c.calls) })).sort((a, b) => b.calls - a.calls);
  const byHour = [...hours.values()].map((h) => ({ ...h, connectRate: rate(h.connected, h.calls) })).sort((a, b) => a.hour - b.hour);
  return { byCaller, byHour };
}

/** Deals leads out one by one in turn, biggest carts first, so each caller gets a fair mix. Pure. */
export function roundRobin<T extends { id: string }>(leads: readonly T[], userIds: readonly string[]): Map<string, string[]> {
  const out = new Map<string, string[]>(userIds.map((u) => [u, []]));
  leads.forEach((lead, i) => out.get(userIds[i % userIds.length])!.push(lead.id));
  return out;
}

// ── Queries ─────────────────────────────────────────────────────────────────────
export type Caller = { id: string; name: string };

/** People of the brand whose role lets them work the call list. */
export async function callers(businessId: string): Promise<Caller[]> {
  const rows = await db.userRole.findMany({
    where: { businessId, user: { isActive: true } },
    select: { userId: true, user: { select: { name: true, email: true } }, role: { select: { name: true, permissions: true } } },
  });
  const byUser = new Map<string, { name: string; roles: { name: string; permissions: string[] }[] }>();
  for (const r of rows) {
    const entry = byUser.get(r.userId) ?? { name: r.user.name || r.user.email, roles: [] };
    entry.roles.push(r.role);
    byUser.set(r.userId, entry);
  }
  return [...byUser.entries()]
    .filter(([, v]) => hasAccess(resolvePermissions(v.roles.map((x) => x.name), v.roles as never), "work.leads"))
    .map(([id, v]) => ({ id, name: v.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

const canAssign = (actor: CurrentUser) => hasAccess(new Set(actor.permissions), "admin.users");

/** Gives chosen leads to one caller (or takes them back with `userId: null`). Only people who manage the team. */
export async function assignLeads(actor: CurrentUser, raw: unknown): Promise<{ ok: true; count: number }> {
  if (!canAssign(actor)) throw new AccessError(403, "Only people who manage the team can hand out leads.");
  const r = (raw ?? {}) as Record<string, unknown>;
  const ids = Array.isArray(r.leadIds) ? r.leadIds.filter((x): x is string => typeof x === "string").slice(0, 500) : [];
  if (ids.length === 0) throw new AccessError(400, "Choose a lead.");
  const userId = r.userId === null ? null : typeof r.userId === "string" ? r.userId : undefined;
  if (userId === undefined) throw new AccessError(400, "Choose who gets it.");
  if (userId !== null && !(await callers(actor.businessId)).some((c) => c.id === userId)) throw new AccessError(400, "That person can't work the call list.");
  const result = await db.$transaction(async (tx) => {
    const res = await tx.cartLead.updateMany({ where: { id: { in: ids }, businessId: actor.businessId }, data: { assignedToId: userId } });
    await recordAudit(tx, { userId: actor.id, businessId: actor.businessId, action: "lead.assigned", entity: "cart_lead", entityId: ids[0], before: {}, after: { count: res.count, to: userId } });
    return res;
  });
  return { ok: true, count: result.count };
}

/** Deals every unassigned lead still to call (carts of the last `days`) out among the chosen callers, biggest first. */
export async function autoAssign(actor: CurrentUser, raw: unknown): Promise<{ ok: true; count: number }> {
  if (!canAssign(actor)) throw new AccessError(403, "Only people who manage the team can hand out leads.");
  const r = (raw ?? {}) as Record<string, unknown>;
  const days = [14, 30, 60, 120].includes(Number(r.days)) ? Number(r.days) : 30;
  const pool = new Set((await callers(actor.businessId)).map((c) => c.id));
  const chosen = Array.isArray(r.userIds) ? r.userIds.filter((x): x is string => typeof x === "string" && pool.has(x)) : [];
  if (chosen.length === 0) throw new AccessError(400, "Choose at least one caller.");
  const now = new Date();
  const board = await leadBoard(actor.businessId, { start: new Date(now.getTime() - days * 86_400_000), end: new Date(now.getTime() + 60_000) }, "todo", now, 20000, { owner: "unassigned" });
  const plan = roundRobin(board.rows, chosen);
  let count = 0;
  await db.$transaction(async (tx) => {
    for (const [userId, leadIds] of plan) {
      if (leadIds.length === 0) continue;
      const res = await tx.cartLead.updateMany({ where: { id: { in: leadIds }, businessId: actor.businessId, assignedToId: null }, data: { assignedToId: userId } });
      count += res.count;
    }
    await recordAudit(tx, { userId: actor.id, businessId: actor.businessId, action: "lead.auto_assigned", entity: "cart_lead", entityId: actor.businessId, before: {}, after: { count, callers: chosen.length, days } });
  });
  return { ok: true, count };
}

export type TeamReport = {
  byCaller: (CallerStats & { name: string; dueCallbacks: number; assigned: number })[];
  byHour: HourStats[];
  total: { calls: number; connected: number; connectRate: number | null };
};

export async function teamReport(businessId: string, days: number, now = new Date()): Promise<TeamReport> {
  const since = new Date(now.getTime() - days * 86_400_000);
  const acts = await db.leadActivity.findMany({ where: { createdAt: { gte: since }, lead: { businessId } }, select: { userId: true, status: true, createdAt: true } });
  const stats = callStats(acts.map((a) => ({ userId: a.userId, status: a.status, at: a.createdAt })));
  const people = await callers(businessId);
  const names = new Map(people.map((p) => [p.id, p.name]));
  const extra = acts.map((a) => a.userId).filter((u): u is string => !!u && !names.has(u));
  if (extra.length) for (const u of await db.user.findMany({ where: { id: { in: [...new Set(extra)] } }, select: { id: true, name: true, email: true } })) names.set(u.id, u.name || u.email);
  const due = await db.cartLead.groupBy({ by: ["assignedToId"], where: { businessId, nextFollowUpAt: { lte: now }, status: "callback" }, _count: true });
  const assigned = await db.cartLead.groupBy({ by: ["assignedToId"], where: { businessId, assignedToId: { not: null }, status: { in: ["new", "no_answer", "callback", "interested"] } }, _count: true });
  const dueOf = new Map(due.map((d) => [d.assignedToId, d._count]));
  const assignedOf = new Map(assigned.map((d) => [d.assignedToId, d._count]));
  const known = new Set(stats.byCaller.map((c) => c.userId));
  const rows = [
    ...stats.byCaller,
    ...people.filter((p) => !known.has(p.id)).map((p): CallerStats => ({ userId: p.id, calls: 0, connected: 0, interested: 0, connectRate: null })),
  ].map((c) => ({ ...c, name: c.userId ? names.get(c.userId) ?? "Someone who left" : "Not recorded", dueCallbacks: dueOf.get(c.userId) ?? 0, assigned: assignedOf.get(c.userId) ?? 0 }));
  const calls = stats.byCaller.reduce((a, c) => a + c.calls, 0);
  const connected = stats.byCaller.reduce((a, c) => a + c.connected, 0);
  return { byCaller: rows, byHour: stats.byHour, total: { calls, connected, connectRate: rate(connected, calls) } };
}
