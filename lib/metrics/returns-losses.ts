// What went wrong after the sale: parcels returned to origin (RTO), parcels the courier lost, orders cancelled, orders refunded, and draft orders that never
// became orders. Parcels count in the period they were picked up; orders and drafts in the period they were made.
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { Window } from "./period";

export type Losses = {
  parcels: number;
  rto: number; rtoValue: number; rtoCost: number;
  lost: number; lostValue: number;
  cancelledParcels: number;
  orders: number; cancelledOrders: number; cancelledValue: number; refundedOrders: number; refundedValue: number;
};
export type DraftSummary = { drafts: number; value: number; completed: number; completedValue: number; open: number; openValue: number; invoiceSent: number; oldestOpen: Date | null };
export type LostParcel = { awb: string; courier: string; orderRef: string | null; shippedAt: Date | null; value: number | null; payment: string | null; state: string | null };

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const r2 = (x: number) => Math.round(x * 100) / 100;

export async function lossesSummary(businessId: string, w: Window): Promise<Losses> {
  const [p] = await db.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
    SELECT COUNT(*)::int AS parcels, COUNT(*) FILTER (WHERE status = 'rto')::int AS rto, COALESCE(SUM(order_value) FILTER (WHERE status = 'rto'), 0) AS "rtoValue",
           COALESCE(SUM(rto_cost) FILTER (WHERE status = 'rto'), 0) AS "rtoCost", COUNT(*) FILTER (WHERE status = 'lost')::int AS lost,
           COALESCE(SUM(order_value) FILTER (WHERE status = 'lost'), 0) AS "lostValue", COUNT(*) FILTER (WHERE status = 'cancelled')::int AS "cancelledParcels"
    FROM shipments WHERE business_id = ${businessId} AND shipped_at >= ${w.start} AND shipped_at < ${w.end}`);
  const [o] = await db.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
    SELECT COUNT(*)::int AS orders, COUNT(*) FILTER (WHERE cancelled_at IS NOT NULL)::int AS "cancelledOrders",
           COALESCE(SUM(total) FILTER (WHERE cancelled_at IS NOT NULL), 0) AS "cancelledValue",
           COUNT(*) FILTER (WHERE cancelled_at IS NULL AND refunded_total > 0)::int AS "refundedOrders",
           COALESCE(SUM(refunded_total) FILTER (WHERE cancelled_at IS NULL), 0) AS "refundedValue"
    FROM orders WHERE business_id = ${businessId} AND order_date >= ${w.start} AND order_date < ${w.end}`);
  return {
    parcels: n(p?.parcels), rto: n(p?.rto), rtoValue: r2(n(p?.rtoValue)), rtoCost: r2(n(p?.rtoCost)), lost: n(p?.lost), lostValue: r2(n(p?.lostValue)), cancelledParcels: n(p?.cancelledParcels),
    orders: n(o?.orders), cancelledOrders: n(o?.cancelledOrders), cancelledValue: r2(n(o?.cancelledValue)), refundedOrders: n(o?.refundedOrders), refundedValue: r2(n(o?.refundedValue)),
  };
}

export async function lostParcels(businessId: string, w: Window, limit = 25): Promise<LostParcel[]> {
  const rows = await db.shipment.findMany({
    where: { businessId, status: "lost", shippedAt: { gte: w.start, lt: w.end } }, orderBy: { shippedAt: "desc" }, take: limit,
    select: { awb: true, courier: true, orderRef: true, shippedAt: true, orderValue: true, paymentType: true, state: true },
  });
  return rows.map((r) => ({ awb: r.awb, courier: r.courier, orderRef: r.orderRef, shippedAt: r.shippedAt, value: r.orderValue === null ? null : Number(r.orderValue), payment: r.paymentType, state: r.state }));
}

export async function draftSummary(businessId: string, w: Window): Promise<DraftSummary> {
  const [r] = await db.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
    SELECT COUNT(*)::int AS drafts, COALESCE(SUM(total), 0) AS value,
           COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS completed, COALESCE(SUM(total) FILTER (WHERE status = 'COMPLETED'), 0) AS "completedValue",
           COUNT(*) FILTER (WHERE status <> 'COMPLETED')::int AS open, COALESCE(SUM(total) FILTER (WHERE status <> 'COMPLETED'), 0) AS "openValue",
           COUNT(*) FILTER (WHERE status = 'INVOICE_SENT')::int AS "invoiceSent", MIN(created_at) FILTER (WHERE status <> 'COMPLETED') AS "oldestOpen"
    FROM draft_orders WHERE business_id = ${businessId} AND created_at >= ${w.start} AND created_at < ${w.end}`);
  return { drafts: n(r?.drafts), value: r2(n(r?.value)), completed: n(r?.completed), completedValue: r2(n(r?.completedValue)), open: n(r?.open), openValue: r2(n(r?.openValue)), invoiceSent: n(r?.invoiceSent), oldestOpen: (r?.oldestOpen as Date | null) ?? null };
}

export async function openDrafts(businessId: string, w: Window, limit = 25) {
  return db.draftOrder.findMany({ where: { businessId, status: { not: "COMPLETED" }, createdAt: { gte: w.start, lt: w.end } }, orderBy: { total: "desc" }, take: limit, select: { name: true, status: true, createdAt: true, total: true, tags: true } });
}

export async function hasDrafts(businessId: string): Promise<boolean> {
  return (await db.draftOrder.count({ where: { businessId }, take: 1 })) > 0;
}
