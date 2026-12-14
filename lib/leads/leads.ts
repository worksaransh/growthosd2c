// The sales team's call list: people who left a cart, one row each, with where the calls stand. Contact details live only in cart_leads (read from GoKwik's cart report);
// whether someone has since bought is always worked out from the orders (by the phone/email fingerprint), never typed in, so a finished sale drops off the list by itself.
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { emailKey, normalizeEmail, normalizePhone, phoneKey } from "@/lib/abandoned/buyer-key";
import { recordAudit } from "@/lib/audit";
import type { CurrentUser } from "@/lib/access/current-user";
import { AccessError } from "@/lib/access/errors";
import { db } from "@/lib/db";
import type { Window } from "@/lib/metrics/period";
import { CLOSED_STATUSES, isStatus, type LeadStatus } from "./status";
import { tierCuts, tierFor, type Tier } from "./tiers";

export { CLOSED_STATUSES, OPEN_STATUSES, STATUSES, STATUS_LABEL, isStatus, type LeadStatus } from "./status";

export type ContactIn = { buyerKey: string; name: string | null; phone: string | null; email: string | null };

/** Called when a cart report is read: makes a lead for every buyer who has a phone or email and refreshes their contact. Never touches the call status. */
export async function syncLeads(client: PrismaClient, businessId: string, rows: readonly { createdAt: Date; phoneKey: string | null; emailKey: string | null; buyerName: string | null; buyerPhone: string | null; buyerEmail: string | null }[]): Promise<number> {
  const byKey = new Map<string, { at: Date; c: ContactIn }>();
  for (const r of rows) {
    const key = r.phoneKey ?? r.emailKey;
    if (!key) continue;
    const prev = byKey.get(key);
    if (!prev || r.createdAt > prev.at) byKey.set(key, { at: r.createdAt, c: { buyerKey: key, name: r.buyerName?.trim().slice(0, 120) || prev?.c.name || null, phone: normalizePhone(r.buyerPhone), email: normalizeEmail(r.buyerEmail) } });
  }
  const all = [...byKey.values()].map((v) => v.c);
  for (let i = 0; i < all.length; i += 300) {
    await client.$transaction(
      all.slice(i, i + 300).map((c) =>
        client.cartLead.upsert({
          where: { businessId_buyerKey: { businessId, buyerKey: c.buyerKey } },
          create: { businessId, buyerKey: c.buyerKey, name: c.name, phone: c.phone, email: c.email },
          update: { ...(c.name ? { name: c.name } : {}), ...(c.phone ? { phone: c.phone } : {}), ...(c.email ? { email: c.email } : {}) },
        }),
      ),
    );
  }
  return all.length;
}

export type LeadRow = {
  id: string;
  name: string | null;
  phone: string | null;
  email: string | null;
  status: LeadStatus;
  attempts: number;
  note: string | null;
  nextFollowUpAt: Date | null;
  lastContactedAt: Date | null;
  assignedTo: string | null;
  assignedToId: string | null;
  tier: Tier;
  carts: number;
  value: number;
  products: string[];
  stage: string | null;
  firstCartAt: Date;
  lastCartAt: Date;
  /** Placed an order after the first of these carts: the lead is won (or was never needed). */
  orderedAt: Date | null;
  orderedValue: number | null;
  pastOrders: number;
};
export type LeadTab = "todo" | "callbacks" | "interested" | "won" | "closed";
export type LeadBoard = { counts: Record<LeadTab, number>; rows: LeadRow[]; wonAfterCall: number; wonValue: number; called: number };

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Pure tab test: `now` decides what is a due call-back. */
export function tabOf(l: Pick<LeadRow, "status" | "orderedAt" | "nextFollowUpAt">, now: Date): LeadTab {
  if (l.orderedAt) return "won";
  if ((CLOSED_STATUSES as readonly string[]).includes(l.status)) return "closed";
  if (l.nextFollowUpAt && l.nextFollowUpAt <= now && l.status !== "new") return "callbacks";
  if (l.status === "interested") return "interested";
  return "todo";
}

/** owner: everyone, one caller, or nobody yet; tier: one value tier. Tab counts follow the filters, so they add up to what is listed. */
export type LeadFilter = { owner?: "all" | "unassigned" | string; tier?: Tier | "all" };

export async function leadBoard(businessId: string, w: Window, tab: LeadTab, now = new Date(), limit = 150, filter: LeadFilter = {}): Promise<LeadBoard> {
  const carts = await db.abandonedCart.findMany({ where: { businessId, createdAt: { gte: w.start, lt: w.end } }, select: { createdAt: true, amount: true, product: true, dropStage: true, phoneKey: true, emailKey: true } });
  const groups = new Map<string, typeof carts>();
  for (const c of carts) {
    const key = c.phoneKey ?? c.emailKey;
    if (key) groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  const leads = await db.cartLead.findMany({ where: { businessId, buyerKey: { in: [...groups.keys()] } }, include: { assignedTo: { select: { name: true, email: true } } } });

  // Orders by the same fingerprints: a customer whose phone or email matches the lead.
  const custs = await db.customer.findMany({ where: { businessId }, select: { id: true, phone: true, email: true } });
  const owner = new Map<string, string>();
  for (const c of custs) {
    const pk = phoneKey(c.phone);
    const ek = emailKey(c.email);
    if (pk) owner.set(pk, c.id);
    if (ek) owner.set(ek, c.id);
  }
  const ids = [...new Set(leads.map((l) => owner.get(l.buyerKey)).filter((x): x is string => !!x))];
  const orders = ids.length ? await db.order.findMany({ where: { businessId, cancelledAt: null, customerId: { in: ids } }, select: { customerId: true, orderDate: true, total: true } }) : [];
  const ordersOf = new Map<string, { at: Date; total: number }[]>();
  for (const o of orders) ordersOf.set(o.customerId!, [...(ordersOf.get(o.customerId!) ?? []), { at: o.orderDate, total: Number(o.total) }]);

  const allRows: LeadRow[] = leads.map((l) => {
    const cs = groups.get(l.buyerKey)!;
    const first = cs.reduce((a, c) => (c.createdAt < a ? c.createdAt : a), cs[0].createdAt);
    const last = cs.reduce((a, c) => (c.createdAt > a.createdAt ? c : a), cs[0]);
    const mine = ordersOf.get(owner.get(l.buyerKey) ?? "") ?? [];
    const after = mine.filter((o) => o.at >= first).sort((a, b) => a.at.getTime() - b.at.getTime())[0];
    return {
      id: l.id, name: l.name, phone: l.phone, email: l.email, status: isStatus(l.status) ? l.status : "new", attempts: l.attempts, note: l.note, nextFollowUpAt: l.nextFollowUpAt, lastContactedAt: l.lastContactedAt,
      assignedTo: l.assignedTo ? l.assignedTo.name || l.assignedTo.email : null,
      assignedToId: l.assignedToId,
      tier: "mid" as Tier,
      carts: cs.length, value: r2(cs.reduce((a, c) => a + Number(c.amount), 0)), products: [...new Set(cs.map((c) => c.product).filter((p): p is string => !!p))].slice(0, 3),
      stage: last.dropStage, firstCartAt: first, lastCartAt: last.createdAt, orderedAt: after?.at ?? null, orderedValue: after ? after.total : null, pastOrders: mine.filter((o) => o.at < first).length,
    };
  });

  const cuts = tierCuts(allRows.map((r) => r.value));
  for (const r of allRows) r.tier = tierFor(r.value, cuts);
  const rows = allRows.filter((r) => (!filter.owner || filter.owner === "all" || (filter.owner === "unassigned" ? r.assignedToId === null : r.assignedToId === filter.owner)) && (!filter.tier || filter.tier === "all" || r.tier === filter.tier));
  const counts: Record<LeadTab, number> = { todo: 0, callbacks: 0, interested: 0, won: 0, closed: 0 };
  for (const r of rows) counts[tabOf(r, now)] += 1;
  const called = rows.filter((r) => r.lastContactedAt).length;
  const won = rows.filter((r) => r.orderedAt && r.lastContactedAt && r.lastContactedAt <= r.orderedAt);
  const shown = rows
    .filter((r) => tabOf(r, now) === tab)
    .sort((a, b) => {
      if (tab === "callbacks") return (a.nextFollowUpAt?.getTime() ?? 0) - (b.nextFollowUpAt?.getTime() ?? 0);
      if (tab === "won") return (b.orderedAt?.getTime() ?? 0) - (a.orderedAt?.getTime() ?? 0);
      return b.value - a.value;
    })
    .slice(0, limit);
  return { counts, rows: shown, called, wonAfterCall: won.length, wonValue: r2(won.reduce((a, r) => a + (r.orderedValue ?? 0), 0)) };
}

export type LeadUpdate = { leadId: string; status: LeadStatus; note: string | null; followUpOn: string | null };

/** Logs a call on a lead: sets where it stands, keeps the note, schedules the next call, and records who did it. */
export async function logCall(actor: CurrentUser, raw: unknown): Promise<{ ok: true }> {
  if (!actor.permissions.includes("work.leads")) throw new AccessError(403, "Your role can't log calls.");
  const r = (raw ?? {}) as Record<string, unknown>;
  if (typeof r.leadId !== "string" || !isStatus(r.status)) throw new AccessError(400, "Choose what happened on the call.");
  const status: LeadStatus = r.status;
  const note = typeof r.note === "string" ? r.note.trim().slice(0, 500) || null : null;
  let follow: Date | null = null;
  if (typeof r.followUpOn === "string" && r.followUpOn !== "") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.followUpOn)) throw new AccessError(400, "Pick the call-back date again.");
    follow = new Date(`${r.followUpOn}T00:00:00+05:30`);
    if (Number.isNaN(follow.getTime())) throw new AccessError(400, "Pick the call-back date again.");
  }
  if (status === "callback" && !follow) throw new AccessError(400, "Say when to call back.");
  const lead = await db.cartLead.findFirst({ where: { id: r.leadId, businessId: actor.businessId }, select: { id: true, status: true, assignedToId: true } });
  if (!lead) throw new AccessError(404, "That lead isn't in this brand.");
  const closed = (CLOSED_STATUSES as readonly string[]).includes(status);
  await db.$transaction(async (tx: Prisma.TransactionClient) => {
    await tx.cartLead.update({ where: { id: lead.id }, data: { status, note, nextFollowUpAt: closed ? null : follow, lastContactedAt: new Date(), attempts: { increment: 1 }, ...(lead.assignedToId ? {} : { assignedToId: actor.id }) } });
    await tx.leadActivity.create({ data: { leadId: lead.id, userId: actor.id, status, note } });
    await recordAudit(tx, { userId: actor.id, businessId: actor.businessId, action: "lead.call_logged", entity: "cart_lead", entityId: lead.id, before: { status: lead.status }, after: { status } });
  });
  return { ok: true };
}

export async function leadHistory(businessId: string, leadId: string) {
  const lead = await db.cartLead.findFirst({ where: { id: leadId, businessId }, select: { id: true } });
  if (!lead) return [];
  return db.leadActivity.findMany({ where: { leadId }, orderBy: { createdAt: "desc" }, take: 10, select: { status: true, note: true, createdAt: true, user: { select: { name: true, email: true } } } });
}
