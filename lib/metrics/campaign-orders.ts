// What each Meta campaign cost against the orders whose last-visit campaign tag is that campaign's name, and how much of that revenue stayed.
// Shopify records the utm_campaign each buyer arrived with, but ad links are tagged by hand in many ways (the campaign name, an ad-set name, a slug,
// a numeric id), so only a tag that equals a Meta campaign's name (ignoring case and spacing) is matched. What doesn't match is reported as its own
// line: the gap is the size of the tagging problem, never hidden.
//
// Per campaign: ad spend (the same figures the P&L's Meta line adds up), orders by that tag and their net revenue, the revenue kept once orders whose
// parcel came back are taken out (open parcels at your own return rate, so partly an estimate), the delivered ROAS on that, and Meta's own ROAS, which is
// Missing when Meta's report carried no purchase value (never zero).
import { Prisma } from "@/generated/prisma/client";
import type { DateRange } from "@/lib/date-range";
import { db } from "@/lib/db";
import type { DataStatus } from "@/lib/data-status";
import { deliveredRevenue, deliveredRoas, loadReturnRates, paymentTypeOf, PARCEL_OUTCOME, type DeliveredRevenue, type Outcome, type OrderOutcome } from "./delivered-revenue";
import { adsByCampaign } from "./marketing";
import { ORDERS } from "./sales";
import type { Window } from "./period";

export type CampaignPayback = {
  campaign: string;
  spend: number;
  /** Orders that stood whose last-visit campaign tag is this campaign's name. */
  orders: number;
  /** Net revenue of those orders (what the rest of the app calls net revenue). */
  revenue: number;
  costPerOrder: number | null;
  /** Shopify net revenue ÷ spend, on last-click tags. */
  roas: number | null;
  /** Revenue that stayed once returned orders are out, and the ROAS on it. Null when no courier report exists, or an open order has no return rate to estimate with. */
  keptRevenue: number | null;
  returnedOrders: number;
  openOrders: number;
  deliveredRoas: number | null;
  /** Calculated when every matched order's parcel is known, Estimated when some are still open, Missing when it can't be worked out. */
  deliveredStatus: DataStatus;
  /** Meta's own purchase value ÷ the spend that came with a value. Null (Missing) when Meta's report carried no value for this campaign. */
  platformRoas: number | null;
  /** Actual; Partial when only some of the campaign's spend came with a purchase value; Missing when none did. */
  platformStatus: DataStatus;
};
export type CampaignPaybackResult = {
  rows: CampaignPayback[];
  spend: number;
  unmatched: { orders: number; revenue: number };
  taggedOrders: number;
  matchedOrders: number;
  /** Whether any courier report is imported: without one nothing can be known to have come back, so delivered figures are Missing. */
  shipmentsImported: boolean;
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const ratioOrNull = (v: number | null) => (v === null ? null : r2(v));
export const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();

type OrderRow = { tag: string | null; paymentType: string | null; netRevenue: unknown; outcome: Outcome };

/** Pure: a campaign's matched orders into the figures that need no database. */
export function campaignFigures(
  spend: number,
  platform: { conversionValue: number | null; spendWithValue: number },
  orders: readonly OrderOutcome[],
  rates: Parameters<typeof deliveredRevenue>[1] | null,
): Omit<CampaignPayback, "campaign"> {
  const revenue = r2(orders.reduce((a, o) => a + o.netRevenue, 0));
  const delivered: DeliveredRevenue | null = rates ? deliveredRevenue(orders, rates) : null;
  const platformRoas = platform.conversionValue !== null && platform.spendWithValue > 0 ? r2(platform.conversionValue / platform.spendWithValue) : null;
  return {
    spend,
    orders: orders.length,
    revenue,
    costPerOrder: orders.length ? r2(spend / orders.length) : null,
    roas: spend > 0 && revenue > 0 ? r2(revenue / spend) : null,
    keptRevenue: delivered ? delivered.keptRevenue : null,
    returnedOrders: delivered?.orders.returned ?? 0,
    openOrders: delivered?.orders.open ?? 0,
    deliveredRoas: ratioOrNull(delivered && orders.length > 0 ? deliveredRoas(delivered.keptRevenue, spend) : null),
    deliveredStatus: !delivered || orders.length === 0 ? "missing" : delivered.estimated ? "estimated" : "calculated",
    platformRoas,
    platformStatus: platformRoas === null ? "missing" : platform.spendWithValue < spend - 0.005 ? "partial" : "actual",
  };
}

export async function campaignPayback(businessId: string, w: Window, range: DateRange, limit = 30): Promise<CampaignPaybackResult> {
  // Spend comes from the same ad query the P&L's Meta line uses (shallowest depth per campaign and day, the period's calendar days), so the two agree.
  const campaigns = await adsByCampaign(businessId, range, ["meta"], 10_000);
  const spendByName = new Map<string, { name: string; spend: number; conversionValue: number | null; spendWithValue: number }>();
  for (const c of campaigns) {
    if (c.spend <= 0) continue;
    const k = norm(c.name);
    const cur = spendByName.get(k) ?? { name: c.name, spend: 0, conversionValue: null, spendWithValue: 0 };
    cur.spend += c.spend;
    if (c.conversionValue !== null) cur.conversionValue = (cur.conversionValue ?? 0) + c.conversionValue;
    cur.spendWithValue += c.spendWithValue;
    spendByName.set(k, cur);
  }

  const parcel = PARCEL_OUTCOME(businessId);
  const [orderRows, rates] = await Promise.all([
    db.$queryRaw<OrderRow[]>(Prisma.sql`
      WITH ${ORDERS(businessId, w)}
      SELECT a.last_campaign AS tag, o.payment_type AS "paymentType", o.net_revenue::float8 AS "netRevenue", ${parcel.outcome} AS outcome
      FROM o JOIN order_attribution a ON a.business_id = ${businessId} AND a.shopify_order_id = o.shopify_order_id
      ${parcel.join}
      WHERE o.cancelled_at IS NULL AND a.last_channel = 'Meta ads'
      GROUP BY o.id, a.last_campaign, o.payment_type, o.net_revenue`),
    loadReturnRates(businessId),
  ]);

  const byTag = new Map<string, OrderOutcome[]>();
  for (const o of orderRows) {
    const k = norm(o.tag);
    const list = byTag.get(k) ?? [];
    list.push({ paymentType: paymentTypeOf(o.paymentType), netRevenue: Number(o.netRevenue), outcome: o.outcome });
    byTag.set(k, list);
  }

  const used = new Set<string>();
  const rows: CampaignPayback[] = [...spendByName.entries()].map(([k, s]) => {
    const matched = byTag.get(k) ?? [];
    if (matched.length > 0) used.add(k);
    return { campaign: s.name, ...campaignFigures(r2(s.spend), { conversionValue: s.conversionValue === null ? null : r2(s.conversionValue), spendWithValue: s.spendWithValue }, matched, rates) };
  });
  rows.sort((a, b) => b.spend - a.spend);

  let unmatchedOrders = 0, unmatchedRevenue = 0, tagged = 0;
  for (const [k, list] of byTag) {
    tagged += list.length;
    if (!used.has(k)) { unmatchedOrders += list.length; unmatchedRevenue += list.reduce((a, o) => a + o.netRevenue, 0); }
  }
  return {
    rows: rows.slice(0, limit),
    spend: r2(rows.reduce((a, r) => a + r.spend, 0)),
    unmatched: { orders: unmatchedOrders, revenue: r2(unmatchedRevenue) },
    taggedOrders: tagged,
    matchedOrders: tagged - unmatchedOrders,
    shipmentsImported: rates !== null,
  };
}
