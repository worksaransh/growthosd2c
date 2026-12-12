// Checkouts that were started and not finished (GoKwik's abandoned-cart report, see lib/abandoned/gokwik.ts), by the day the cart was made. These are carts, not
// people: one buyer can abandon several. Set against the orders placed in the same period, they give the share of started checkouts that finished.
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { ordersBySource, type SourceRow } from "./order-sources";
import type { Window } from "./period";

export type AbandonedSummary = { carts: number; value: number; avgValue: number; withDiscount: number; highRisk: number };
export type Slice = { key: string; carts: number; value: number };

const f = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const r2 = (n: number) => Math.round(n * 100) / 100;

export async function abandonedSummary(businessId: string, w: Window): Promise<AbandonedSummary> {
  const [row] = await db.$queryRaw<{ carts: number; value: unknown; withDiscount: number; highRisk: number }[]>(Prisma.sql`
    SELECT COUNT(*)::int AS carts, COALESCE(SUM(amount), 0) AS value,
           COUNT(*) FILTER (WHERE discount_total > 0)::int AS "withDiscount", COUNT(*) FILTER (WHERE risk_flag = 'High Risk')::int AS "highRisk"
    FROM abandoned_carts WHERE business_id = ${businessId} AND created_at >= ${w.start} AND created_at < ${w.end}`);
  const carts = row?.carts ?? 0;
  const value = r2(f(row?.value));
  return { carts, value, avgValue: carts ? r2(value / carts) : 0, withDiscount: row?.withDiscount ?? 0, highRisk: row?.highRisk ?? 0 };
}

/** Carts grouped by a fixed column; a cart with no value for it is "Not stated". */
const GROUPS = {
  stage: Prisma.sql`drop_stage`,
  channel: Prisma.sql`channel`,
  product: Prisma.sql`product`,
  landing: Prisma.sql`landing_page`,
} as const;

export async function abandonedBy(businessId: string, w: Window, by: keyof typeof GROUPS, limit = 12): Promise<Slice[]> {
  const rows = await db.$queryRaw<{ key: string; carts: number; value: unknown }[]>(Prisma.sql`
    SELECT COALESCE(NULLIF(TRIM(${GROUPS[by]}), ''), 'Not stated') AS key, COUNT(*)::int AS carts, COALESCE(SUM(amount), 0) AS value
    FROM abandoned_carts WHERE business_id = ${businessId} AND created_at >= ${w.start} AND created_at < ${w.end}
    GROUP BY 1 ORDER BY COUNT(*) DESC, 1 LIMIT ${limit}`);
  return rows.map((x) => ({ key: x.key, carts: x.carts, value: r2(f(x.value)) }));
}

export type CompletionRow = { channel: string; carts: number; orders: number; completion: number | null };

/** For each channel: carts abandoned, orders placed (by the same last-visit channel), and the share of the two that finished. */
export async function completionByChannel(businessId: string, w: Window): Promise<CompletionRow[]> {
  const [carts, orders] = await Promise.all([abandonedBy(businessId, w, "channel", 30), ordersBySource(businessId, w, "last")]);
  const byChannel = new Map<string, CompletionRow>();
  for (const c of carts) byChannel.set(c.key, { channel: c.key, carts: c.carts, orders: 0, completion: null });
  for (const o of orders as SourceRow[]) {
    const row = byChannel.get(o.channel) ?? { channel: o.channel, carts: 0, orders: 0, completion: null };
    row.orders = o.orders;
    byChannel.set(o.channel, row);
  }
  return [...byChannel.values()]
    .filter((r) => r.channel !== "Not attributed" && r.channel !== "Not stated")
    .map((r) => ({ ...r, completion: r.carts + r.orders > 0 ? r.orders / (r.carts + r.orders) : null }))
    .sort((a, b) => b.carts + b.orders - (a.carts + a.orders));
}

export async function hasAbandonedCarts(businessId: string): Promise<boolean> {
  return (await db.abandonedCart.count({ where: { businessId }, take: 1 })) > 0;
}

/** Carts abandoned per calendar day (in the brand's time zone), for the days that had any. */
export async function abandonedPerDay(businessId: string, w: Window, timeZone: string): Promise<Map<string, number>> {
  const rows = await db.$queryRaw<{ day: string; n: number }[]>(Prisma.sql`
    SELECT TO_CHAR(created_at AT TIME ZONE ${timeZone}, 'YYYY-MM-DD') AS day, COUNT(*)::int AS n FROM abandoned_carts
    WHERE business_id = ${businessId} AND created_at >= ${w.start} AND created_at < ${w.end} GROUP BY 1`);
  return new Map(rows.map((r) => [r.day, r.n]));
}
