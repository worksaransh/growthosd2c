import type { Prisma } from "@/generated/prisma/client";
import { AccessError } from "@/lib/access/errors";
import type { CurrentUser } from "@/lib/access/current-user";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { loadParcels } from "@/lib/dashboard/rto-risk-data";
import { fit, score, type Score } from "@/lib/metrics/rto-risk";
import { isOutcome, type ConfirmOutcome } from "./cod-status";

export type CodRow = {
  id: string;
  orderNumber: string;
  orderDate: Date;
  total: number;
  city: string | null;
  state: string | null;
  pincode: string | null;
  name: string | null;
  phone: string | null;
  risk: Score | null;
  outcome: ConfirmOutcome | null;
  note: string | null;
  followUpAt: Date | null;
  calledBy: string | null;
  calledAt: Date | null;
};
export type CodTab = "todo" | "followup" | "done";
const DONE: readonly string[] = ["confirmed", "prepaid_agreed", "wants_cancel", "wrong_number"];

export const tabOfOrder = (outcome: string | null, followUpAt: Date | null, now: Date): CodTab => {
  if (outcome === null) return "todo";
  if (DONE.includes(outcome)) return "done";
  return followUpAt && followUpAt > now ? "followup" : "todo";
};

/** Cash-on-delivery orders from the last `days` days that have not shipped yet, riskiest first, with where each call stands. Names and phones only for those who may see customers. */
export async function codBoard(businessId: string, days: number, tab: CodTab, personal: boolean, now: Date) {
  const parcels = await loadParcels(businessId);
  const model = fit(parcels);
  const orders = await db.order.findMany({
    where: { businessId, paymentType: "cod", cancelledAt: null, orderDate: { gte: new Date(now.getTime() - days * 86_400_000) }, fulfillmentStatus: { not: "fulfilled" }, OR: [{ trackingNumbers: null }, { trackingNumbers: "" }] },
    select: {
      id: true, orderNumber: true, orderDate: true, total: true, shippingCity: true, shippingState: true, shippingPincode: true,
      customer: { select: { name: true, phone: true } },
      calls: { orderBy: { createdAt: "desc" }, take: 1, select: { outcome: true, note: true, followUpAt: true, createdAt: true, user: { select: { name: true, email: true } } } },
    },
    take: 3000,
  });
  const rows: CodRow[] = orders.map((o) => {
    const c = o.calls[0];
    return {
      id: o.id, orderNumber: o.orderNumber, orderDate: o.orderDate, total: Number(o.total), city: o.shippingCity, state: o.shippingState, pincode: o.shippingPincode,
      name: personal ? o.customer?.name ?? null : null,
      phone: personal ? (o.customer?.phone ?? "").replace(/\D/g, "").slice(-10) || null : null,
      risk: score(model, { pincode: o.shippingPincode, state: o.shippingState, paymentType: "cod" }),
      outcome: c && isOutcome(c.outcome) ? c.outcome : null,
      note: c?.note ?? null, followUpAt: c?.followUpAt ?? null, calledAt: c?.createdAt ?? null, calledBy: c?.user ? c.user.name || c.user.email : null,
    };
  });
  const counts: Record<CodTab, number> = { todo: 0, followup: 0, done: 0 };
  for (const r of rows) counts[tabOfOrder(r.outcome, r.followUpAt, now)] += 1;
  const shown = rows.filter((r) => tabOfOrder(r.outcome, r.followUpAt, now) === tab).sort((a, b) => (b.risk?.percent ?? -1) - (a.risk?.percent ?? -1) || b.total - a.total);
  return { counts, rows: shown.slice(0, 100), hasModel: parcels.length > 0 };
}

export async function logOrderCall(actor: CurrentUser, raw: unknown): Promise<{ ok: true }> {
  if (!actor.permissions.includes("work.leads")) throw new AccessError(403, "Your role can't log calls.");
  const r = (raw ?? {}) as Record<string, unknown>;
  if (typeof r.orderId !== "string" || !isOutcome(r.outcome)) throw new AccessError(400, "Choose what the buyer said.");
  const note = typeof r.note === "string" ? r.note.trim().slice(0, 500) || null : null;
  let follow: Date | null = null;
  if (typeof r.followUpOn === "string" && r.followUpOn !== "") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.followUpOn)) throw new AccessError(400, "Pick the call-back date again.");
    follow = new Date(`${r.followUpOn}T00:00:00+05:30`);
    if (Number.isNaN(follow.getTime())) throw new AccessError(400, "Pick the call-back date again.");
  }
  if (r.outcome === "callback" && !follow) throw new AccessError(400, "Say when to call back.");
  const order = await db.order.findFirst({ where: { id: r.orderId, businessId: actor.businessId, paymentType: "cod" }, select: { id: true } });
  if (!order) throw new AccessError(404, "That order isn't in this brand.");
  await db.$transaction(async (tx: Prisma.TransactionClient) => {
    const call = await tx.orderCall.create({ data: { businessId: actor.businessId, orderId: order.id, userId: actor.id, outcome: r.outcome as ConfirmOutcome, note, followUpAt: follow } });
    await recordAudit(tx, { userId: actor.id, businessId: actor.businessId, action: "order.call_logged", entity: "order", entityId: order.id, before: {}, after: { outcome: call.outcome } });
  });
  return { ok: true };
}


/** How many unshipped cash-on-delivery orders from the last `days` days still need a first call or a due call-back. Cheap: no risk model. */
export async function codToConfirmCount(businessId: string, days: number, now: Date): Promise<number> {
  const orders = await db.order.findMany({
    where: { businessId, paymentType: "cod", cancelledAt: null, orderDate: { gte: new Date(now.getTime() - days * 86_400_000) }, fulfillmentStatus: { not: "fulfilled" }, OR: [{ trackingNumbers: null }, { trackingNumbers: "" }] },
    select: { calls: { orderBy: { createdAt: "desc" }, take: 1, select: { outcome: true, followUpAt: true } } },
  });
  return orders.filter((order) => {
    const call = order.calls[0];
    return tabOfOrder(call && isOutcome(call.outcome) ? call.outcome : null, call?.followUpAt ?? null, now) === "todo";
  }).length;
}
