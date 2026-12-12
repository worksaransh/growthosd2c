// New-customer economics: how much of the period's revenue came from first-time buyers, what it cost to win them (nCAC) and what each ad rupee brought in
// from them (nROAS), plus the repeat rate. "New" means no earlier order that stood in the imported history, so it is only as complete as that history.
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { Window } from "./period";

export type NewCustomerTotals = {
  orders: number; revenue: number;
  newOrders: number; newRevenue: number; newCustomers: number;
  returningOrders: number; returningRevenue: number;
  /** Orders with no known buyer (no email or phone): counted in neither group. */
  anonymousOrders: number;
  /** Customers who bought in the period and have two or more orders in all. */
  repeatCustomers: number; customers: number;
};

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const r2 = (x: number) => Math.round(x * 100) / 100;

// Each order of the period flagged as a first-time buyer's order: the buyer has no earlier standing order. Two orders on the same instant count the earlier id as first.
const FLAGGED = (businessId: string, w: Window) => Prisma.sql`
  f AS (
    SELECT o.id, o.customer_id, o.total - o.refunded_total AS value, o.shopify_order_id,
           (o.customer_id IS NOT NULL AND NOT EXISTS (
              SELECT 1 FROM orders x WHERE x.customer_id = o.customer_id AND x.cancelled_at IS NULL AND (x.order_date < o.order_date OR (x.order_date = o.order_date AND x.id < o.id))
           )) AS is_new
    FROM orders o WHERE o.business_id = ${businessId} AND o.order_date >= ${w.start} AND o.order_date < ${w.end} AND o.cancelled_at IS NULL
  )`;

export async function newCustomerTotals(businessId: string, w: Window): Promise<NewCustomerTotals> {
  const [row] = await db.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
    WITH ${FLAGGED(businessId, w)},
    buyers AS (SELECT DISTINCT customer_id FROM f WHERE customer_id IS NOT NULL),
    lifetime AS (SELECT x.customer_id, COUNT(*) AS n FROM orders x JOIN buyers b ON b.customer_id = x.customer_id WHERE x.cancelled_at IS NULL GROUP BY x.customer_id)
    SELECT COUNT(*)::int AS orders, COALESCE(SUM(value), 0) AS revenue,
           COUNT(*) FILTER (WHERE is_new)::int AS "newOrders", COALESCE(SUM(value) FILTER (WHERE is_new), 0) AS "newRevenue",
           COUNT(DISTINCT customer_id) FILTER (WHERE is_new)::int AS "newCustomers",
           COUNT(*) FILTER (WHERE customer_id IS NOT NULL AND NOT is_new)::int AS "returningOrders",
           COALESCE(SUM(value) FILTER (WHERE customer_id IS NOT NULL AND NOT is_new), 0) AS "returningRevenue",
           COUNT(*) FILTER (WHERE customer_id IS NULL)::int AS "anonymousOrders",
           (SELECT COUNT(*) FROM lifetime WHERE n >= 2)::int AS "repeatCustomers", (SELECT COUNT(*) FROM buyers)::int AS customers
    FROM f`);
  const g = (k: string) => n(row?.[k]);
  return {
    orders: g("orders"), revenue: r2(g("revenue")), newOrders: g("newOrders"), newRevenue: r2(g("newRevenue")), newCustomers: g("newCustomers"),
    returningOrders: g("returningOrders"), returningRevenue: r2(g("returningRevenue")), anonymousOrders: g("anonymousOrders"), repeatCustomers: g("repeatCustomers"), customers: g("customers"),
  };
}

export type NewByChannel = { channel: string; orders: number; newCustomers: number; newRevenue: number; revenue: number; newShare: number | null };

/** Orders and first-time buyers by the channel of the buyer's last visit. */
export async function newByChannel(businessId: string, w: Window): Promise<NewByChannel[]> {
  const rows = await db.$queryRaw<{ channel: string; orders: number; newCustomers: number; newRevenue: unknown; revenue: unknown }[]>(Prisma.sql`
    WITH ${FLAGGED(businessId, w)}
    SELECT COALESCE(a.last_channel, 'Not attributed') AS channel, COUNT(*)::int AS orders, COUNT(DISTINCT f.customer_id) FILTER (WHERE f.is_new)::int AS "newCustomers",
           COALESCE(SUM(f.value) FILTER (WHERE f.is_new), 0) AS "newRevenue", COALESCE(SUM(f.value), 0) AS revenue
    FROM f LEFT JOIN order_attribution a ON a.business_id = ${businessId} AND a.shopify_order_id = f.shopify_order_id
    GROUP BY 1 ORDER BY COUNT(*) DESC, 1`);
  return rows.map((r) => ({ channel: r.channel, orders: r.orders, newCustomers: r.newCustomers, newRevenue: r2(n(r.newRevenue)), revenue: r2(n(r.revenue)), newShare: r.orders ? r.newCustomers / r.orders : null }));
}
