// Orders won by messaging channels (WhatsApp and KwikEngage), and how trustworthy the attribution behind them is. Attribution is Shopify's record of the
// buyer's visits (and GoKwik's report for checkouts Shopify can't see); an order with none is "not attributed", so every share here says what it is a share of.
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { Window } from "./period";

export const MESSAGING_CHANNELS = ["WhatsApp", "Kwikengage"] as const;

export type MessagingRow = {
  channel: string; orders: number; revenue: number; aov: number | null; codOrders: number;
  /** Orders whose buyer's FIRST visit was this channel (it started the journey) and whose last visit was something else (it only introduced them). */
  startedHere: number; closedElsewhere: number;
  shareOfOrders: number | null; shareOfAttributed: number | null; shareOfRevenue: number | null;
};
export type AttributionQuality = { orders: number; attributed: number; direct: number; messaging: number };

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const r2 = (x: number) => Math.round(x * 100) / 100;
const ORDERS = (businessId: string, w: Window) => Prisma.sql`o.business_id = ${businessId} AND o.order_date >= ${w.start} AND o.order_date < ${w.end} AND o.cancelled_at IS NULL`;

export async function messagingBreakdown(businessId: string, w: Window): Promise<{ rows: MessagingRow[]; quality: AttributionQuality; totalRevenue: number }> {
  const [totals] = await db.$queryRaw<{ orders: number; attributed: number; direct: number; revenue: unknown }[]>(Prisma.sql`
    SELECT COUNT(*)::int AS orders, COUNT(*) FILTER (WHERE a.last_channel IS NOT NULL)::int AS attributed, COUNT(*) FILTER (WHERE a.last_channel = 'Direct')::int AS direct,
           COALESCE(SUM(o.total - o.refunded_total), 0) AS revenue
    FROM orders o LEFT JOIN order_attribution a ON a.business_id = o.business_id AND a.shopify_order_id = o.shopify_order_id WHERE ${ORDERS(businessId, w)}`);
  const per = await db.$queryRaw<{ channel: string; orders: number; revenue: unknown; cod: number; started: number; closedElsewhere: number }[]>(Prisma.sql`
    SELECT ch.channel, COUNT(*) FILTER (WHERE a.last_channel = ch.channel)::int AS orders,
           COALESCE(SUM(o.total - o.refunded_total) FILTER (WHERE a.last_channel = ch.channel), 0) AS revenue,
           COUNT(*) FILTER (WHERE a.last_channel = ch.channel AND o.payment_type = 'cod')::int AS cod,
           COUNT(*) FILTER (WHERE a.first_channel = ch.channel)::int AS started,
           COUNT(*) FILTER (WHERE a.first_channel = ch.channel AND a.last_channel IS DISTINCT FROM ch.channel)::int AS "closedElsewhere"
    FROM unnest(${[...MESSAGING_CHANNELS]}::text[]) AS ch(channel)
    CROSS JOIN orders o JOIN order_attribution a ON a.business_id = o.business_id AND a.shopify_order_id = o.shopify_order_id
    WHERE ${ORDERS(businessId, w)} GROUP BY ch.channel`);
  const orders = totals?.orders ?? 0, attributed = totals?.attributed ?? 0, totalRevenue = r2(n(totals?.revenue));
  const rows = MESSAGING_CHANNELS.map((channel) => {
    const p = per.find((x) => x.channel === channel);
    const o = p?.orders ?? 0, rev = r2(n(p?.revenue));
    return {
      channel, orders: o, revenue: rev, aov: o ? r2(rev / o) : null, codOrders: p?.cod ?? 0, startedHere: p?.started ?? 0, closedElsewhere: p?.closedElsewhere ?? 0,
      shareOfOrders: orders ? o / orders : null, shareOfAttributed: attributed ? o / attributed : null, shareOfRevenue: totalRevenue ? rev / totalRevenue : null,
    };
  });
  return { rows, totalRevenue, quality: { orders, attributed, direct: totals?.direct ?? 0, messaging: rows.reduce((s, r) => s + r.orders, 0) } };
}

export type CampaignRow = { campaign: string; channel: string; orders: number; revenue: number };

/** The campaigns (message flows) behind messaging orders, by the campaign name in the buyer's last visit. */
export async function messagingCampaigns(businessId: string, w: Window, limit = 15): Promise<CampaignRow[]> {
  const rows = await db.$queryRaw<{ campaign: string; channel: string; orders: number; revenue: unknown }[]>(Prisma.sql`
    SELECT COALESCE(NULLIF(TRIM(a.last_campaign), ''), '(no campaign name)') AS campaign, a.last_channel AS channel, COUNT(*)::int AS orders, COALESCE(SUM(o.total - o.refunded_total), 0) AS revenue
    FROM orders o JOIN order_attribution a ON a.business_id = o.business_id AND a.shopify_order_id = o.shopify_order_id
    WHERE ${ORDERS(businessId, w)} AND a.last_channel IN (${Prisma.join([...MESSAGING_CHANNELS])})
    GROUP BY 1, 2 ORDER BY COUNT(*) DESC, 1 LIMIT ${limit}`);
  return rows.map((r) => ({ campaign: r.campaign, channel: r.channel, orders: r.orders, revenue: r2(n(r.revenue)) }));
}
