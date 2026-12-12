// What each Meta campaign cost against the orders whose last-visit campaign tag is that campaign's name. Shopify records the utm_campaign each buyer arrived
// with, but ad links are tagged by hand in many ways (the campaign name, an ad-set name, a slug, a numeric id), so only a tag that equals a Meta campaign's name
// (ignoring case and spacing) is matched. What doesn't match is reported as its own line: the gap is the size of the tagging problem, never hidden.
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { Window } from "./period";

export type CampaignPayback = { campaign: string; spend: number; orders: number; revenue: number; costPerOrder: number | null; roas: number | null };
export type CampaignPaybackResult = { rows: CampaignPayback[]; spend: number; unmatched: { orders: number; revenue: number }; taggedOrders: number; matchedOrders: number };

const r2 = (n: number) => Math.round(n * 100) / 100;
const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
export const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();

export async function campaignPayback(businessId: string, w: Window, limit = 30): Promise<CampaignPaybackResult> {
  const spendRows = await db.$queryRaw<{ name: string; spend: unknown }[]>(Prisma.sql`
    SELECT c.name, SUM(m.spend) AS spend
    FROM ad_metrics m JOIN campaigns c ON c.id = m.campaign_id JOIN marketing_channels ch ON ch.id = c.channel_id
    WHERE ch.business_id = ${businessId} AND ch.name = 'meta' AND m.level = 'campaign' AND m.date >= ${w.start}::date AND m.date < ${w.end}::date
    GROUP BY c.name HAVING SUM(m.spend) > 0`);
  const orderRows = await db.$queryRaw<{ tag: string | null; orders: number; revenue: unknown }[]>(Prisma.sql`
    SELECT a.last_campaign AS tag, COUNT(*)::int AS orders, COALESCE(SUM(o.total - o.refunded_total), 0) AS revenue
    FROM orders o JOIN order_attribution a ON a.business_id = o.business_id AND a.shopify_order_id = o.shopify_order_id
    WHERE o.business_id = ${businessId} AND o.order_date >= ${w.start} AND o.order_date < ${w.end} AND o.cancelled_at IS NULL AND a.last_channel = 'Meta ads'
    GROUP BY 1`);
  const byName = new Map<string, { orders: number; revenue: number }>();
  for (const o of orderRows) {
    const k = norm(o.tag);
    const cur = byName.get(k) ?? { orders: 0, revenue: 0 };
    cur.orders += o.orders;
    cur.revenue += n(o.revenue);
    byName.set(k, cur);
  }
  const used = new Set<string>();
  const rows: CampaignPayback[] = spendRows.map((s) => {
    const k = norm(s.name);
    const hit = byName.get(k);
    if (hit) used.add(k);
    const spend = r2(n(s.spend));
    const orders = hit?.orders ?? 0;
    const revenue = r2(hit?.revenue ?? 0);
    return { campaign: s.name, spend, orders, revenue, costPerOrder: orders ? r2(spend / orders) : null, roas: spend > 0 && revenue > 0 ? r2(revenue / spend) : null };
  });
  rows.sort((a, b) => b.spend - a.spend);
  let unmatchedOrders = 0, unmatchedRevenue = 0, tagged = 0;
  for (const [k, v] of byName) {
    tagged += v.orders;
    if (!used.has(k)) { unmatchedOrders += v.orders; unmatchedRevenue += v.revenue; }
  }
  return { rows: rows.slice(0, limit), spend: r2(rows.reduce((a, r) => a + r.spend, 0)), unmatched: { orders: unmatchedOrders, revenue: r2(unmatchedRevenue) }, taggedOrders: tagged, matchedOrders: tagged - unmatchedOrders };
}
