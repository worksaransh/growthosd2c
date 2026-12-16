// Orders that were probably placed twice by mistake: the same buyer, the same amount, a short time apart (a double click on Pay, a retry after a slow page, a phone order
// entered again). The earlier order is kept as the real one and the later is flagged. Only orders with a customer can be checked; the rest are counted, not guessed.
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { Window } from "./period";

export type DuplicateTier = "likely" | "possible";
export type DuplicateRow = {
  tier: DuplicateTier;
  keptNumber: string;
  extraNumber: string;
  placedAt: Date;
  gapMinutes: number;
  total: number;
  paymentType: string | null;
  sameItems: boolean;
  /** Where the extra one is: still open and cancellable, or already on its way. */
  state: "cancelled" | "not_shipped" | "shipped";
  customer: string | null;
};
export type DuplicateSummary = { likely: number; possible: number; extraValue: number; stillCancellable: number; notChecked: number; rows: DuplicateRow[] };

/** Same items and within an hour is "likely"; same amount within a day but different items or a longer gap is "possible". */
export const LIKELY_MINUTES = 60;
export const POSSIBLE_MINUTES = 24 * 60;

export function tierOf(gapMinutes: number, sameItems: boolean): DuplicateTier | null {
  if (gapMinutes <= LIKELY_MINUTES && sameItems) return "likely";
  if (gapMinutes <= POSSIBLE_MINUTES) return "possible";
  return null;
}

export async function duplicateOrders(businessId: string, w: Window, limit = 100): Promise<DuplicateSummary> {
  const rows = await db.$queryRaw<
    { kept: string; extra: string; at: Date; gap: number; total: unknown; paymentType: string | null; sameItems: boolean; cancelled: boolean; fulfillment: string; name: string | null }[]
  >(Prisma.sql`
    WITH o AS (
      SELECT o.id, o.order_number, o.order_date, o.total, o.payment_type, o.customer_id, o.cancelled_at, o.fulfillment_status,
             (SELECT string_agg(COALESCE(i.sku, i.title, '') || 'x' || i.quantity, '|' ORDER BY COALESCE(i.sku, i.title, ''), i.quantity) FROM order_items i WHERE i.order_id = o.id) AS items
      FROM orders o
      WHERE o.business_id = ${businessId} AND o.customer_id IS NOT NULL AND o.order_date >= ${new Date(w.start.getTime() - 86_400_000)} AND o.order_date < ${w.end}
    ), p AS (
      SELECT o.*, LAG(o.order_number) OVER s AS prev_number, LAG(o.order_date) OVER s AS prev_date, LAG(o.items) OVER s AS prev_items, LAG(o.cancelled_at) OVER s AS prev_cancelled
      FROM o WINDOW s AS (PARTITION BY o.customer_id, o.total ORDER BY o.order_date, o.order_number)
    )
    SELECT p.prev_number AS kept, p.order_number AS extra, p.order_date AS at, ROUND(EXTRACT(EPOCH FROM (p.order_date - p.prev_date)) / 60)::int AS gap, p.total,
           p.payment_type AS "paymentType", (p.items IS NOT DISTINCT FROM p.prev_items) AS "sameItems", (p.cancelled_at IS NOT NULL) AS cancelled, p.fulfillment_status AS fulfillment, c.name
    FROM p LEFT JOIN customers c ON c.id = p.customer_id
    WHERE p.prev_date IS NOT NULL AND p.order_date >= ${w.start} AND p.prev_cancelled IS NULL
      AND p.order_date - p.prev_date <= make_interval(mins => ${POSSIBLE_MINUTES})
    ORDER BY p.order_date DESC LIMIT ${limit}`);
  const [{ n } = { n: 0 }] = await db.$queryRaw<{ n: number }[]>(Prisma.sql`SELECT COUNT(*)::int AS n FROM orders WHERE business_id = ${businessId} AND customer_id IS NULL AND cancelled_at IS NULL AND order_date >= ${w.start} AND order_date < ${w.end}`);

  const out: DuplicateRow[] = rows.map((r) => ({
    tier: tierOf(r.gap, r.sameItems) ?? "possible",
    keptNumber: r.kept,
    extraNumber: r.extra,
    placedAt: r.at,
    gapMinutes: r.gap,
    total: Number(r.total),
    paymentType: r.paymentType,
    sameItems: r.sameItems,
    state: r.cancelled ? "cancelled" : /^(fulfilled|shipped|partial)/i.test(r.fulfillment) ? "shipped" : "not_shipped",
    customer: r.name,
  }));
  const live = out.filter((r) => r.state !== "cancelled");
  return {
    likely: out.filter((r) => r.tier === "likely").length,
    possible: out.filter((r) => r.tier === "possible").length,
    extraValue: Math.round(live.reduce((a, r) => a + r.total, 0) * 100) / 100,
    stillCancellable: live.filter((r) => r.state === "not_shipped").length,
    notChecked: n,
    rows: out,
  };
}
