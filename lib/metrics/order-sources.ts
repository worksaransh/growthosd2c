// Where orders came from, by Shopify's own record of each buyer's first and last visit (see lib/attribution). Orders that stood in the period (not cancelled),
// valued at what the buyer paid less what was refunded. An order Shopify has no journey for is shown as "Not attributed", never dropped.
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { Window } from "./period";

export type SourceModel = "first" | "last";
export type SourceRow = { channel: string; orders: number; value: number };

const CHANNEL: Record<SourceModel, Prisma.Sql> = { first: Prisma.sql`a.first_channel`, last: Prisma.sql`a.last_channel` };

export async function ordersBySource(businessId: string, w: Window, model: SourceModel): Promise<SourceRow[]> {
  const rows = await db.$queryRaw<{ channel: string; orders: number; value: unknown }[]>(Prisma.sql`
    SELECT COALESCE(${CHANNEL[model]}, 'Not attributed') AS channel, COUNT(*)::int AS orders, COALESCE(SUM(o.total - o.refunded_total), 0) AS value
    FROM orders o
    LEFT JOIN order_attribution a ON a.business_id = o.business_id AND a.shopify_order_id = o.shopify_order_id
    WHERE o.business_id = ${businessId} AND o.order_date >= ${w.start} AND o.order_date < ${w.end} AND o.cancelled_at IS NULL
    GROUP BY 1 ORDER BY COUNT(*) DESC, 1`);
  return rows.map((r) => ({ channel: r.channel, orders: r.orders, value: Math.round(Number(r.value) * 100) / 100 }));
}

export type SourceCoverage = { orders: number; attributed: number };

/** How many of the period's orders have a journey Shopify has finished attributing. */
export async function sourceCoverage(businessId: string, w: Window): Promise<SourceCoverage> {
  const [row] = await db.$queryRaw<{ orders: number; attributed: number }[]>(Prisma.sql`
    SELECT COUNT(*)::int AS orders, COUNT(a.id) FILTER (WHERE a.ready)::int AS attributed
    FROM orders o LEFT JOIN order_attribution a ON a.business_id = o.business_id AND a.shopify_order_id = o.shopify_order_id
    WHERE o.business_id = ${businessId} AND o.order_date >= ${w.start} AND o.order_date < ${w.end} AND o.cancelled_at IS NULL`);
  return { orders: row?.orders ?? 0, attributed: row?.attributed ?? 0 };
}

export async function hasOrderSources(businessId: string): Promise<boolean> {
  return (await db.orderAttribution.count({ where: { businessId }, take: 1 })) > 0;
}
