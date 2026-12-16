// Orders and revenue by the utm tags the buyer arrived with, from Shopify's / GoKwik's record of each order's first and last visit (order_attribution).
// Ad links are tagged by hand, so the same thing is written many ways ("Facebook" and "facebook", "paid-social" and "paid_social"). Source and medium are
// compared lower-case with dashes, dots and spaces read as underscores; campaign, content and term are compared lower-case and trimmed. An order with no tag is
// "(not set)", never dropped, so the rows always add up to every order that stood in the period.
// Revenue is net revenue, what the rest of the app calls it (items less discounts and refunds; cancelled orders are out), so a ROAS here ties to the other screens.
// "Kept" is that revenue once orders whose parcel came back are taken out (open parcels at your own return rate, so partly an estimate).
// Spend can only be attached where the tag is a campaign name: a utm_campaign that equals an ad campaign's name (Meta or Google, ignoring case and spacing).
import { Prisma } from "@/generated/prisma/client";
import type { DateRange } from "@/lib/date-range";
import { db } from "@/lib/db";
import type { DataStatus } from "@/lib/data-status";
import { deliveredRevenue, deliveredRoas, loadReturnRates, paymentTypeOf, PARCEL_OUTCOME, type Outcome, type OrderOutcome } from "./delivered-revenue";
import { adsByCampaign } from "./marketing";
import type { Window } from "./period";
import { ORDERS } from "./sales";

export type UtmModel = "first" | "last";
export type UtmDimension = "source" | "medium" | "campaign" | "content" | "term" | "combo";
export type UtmRow = {
  source: string | null;
  medium: string | null;
  campaign: string | null;
  content: string | null;
  term: string | null;
  orders: number;
  /** Net revenue of those orders. */
  revenue: number;
  /** Revenue that stayed once returned orders are out. Null when no courier report exists, or an open order has no return rate to estimate with. */
  keptRevenue: number | null;
  returnedOrders: number;
  keptStatus: DataStatus;
  /** Ad spend of the campaign whose name this tag equals; null where the tag matches no ad campaign (or the view isn't by campaign). */
  spend: number | null;
  roas: number | null;
  deliveredRoas: number | null;
};
export type UtmReport = { rows: UtmRow[]; shipmentsImported: boolean; spendMatched: number; spendTotal: number | null };

export const NOT_SET = "(not set)";

const field = (model: UtmModel, name: string) => Prisma.raw(`a.${model}_${name}`);
const loose = (model: UtmModel, name: "source" | "medium") => Prisma.sql`NULLIF(regexp_replace(lower(btrim(${field(model, name)})), '[-.\\s]+', '_', 'g'), '')`;
const plain = (model: UtmModel, name: "campaign" | "content" | "term") => Prisma.sql`NULLIF(lower(btrim(${field(model, name)})), '')`;
const NULL_TEXT = Prisma.sql`NULL::text`;

const r2 = (n: number) => Math.round(n * 100) / 100;
export const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();

type OrderRow = { source: string | null; medium: string | null; campaign: string | null; content: string | null; term: string | null; paymentType: string | null; netRevenue: unknown; outcome: Outcome };

export async function utmReport(businessId: string, w: Window, range: DateRange, model: UtmModel, dimension: UtmDimension): Promise<UtmReport> {
  const wants = (...d: UtmDimension[]) => d.includes(dimension);
  const parcel = PARCEL_OUTCOME(businessId);
  const [orderRows, rates, campaigns] = await Promise.all([
    db.$queryRaw<OrderRow[]>(Prisma.sql`
      WITH ${ORDERS(businessId, w)}
      SELECT ${wants("source", "combo") ? loose(model, "source") : NULL_TEXT} AS source,
             ${wants("medium", "combo") ? loose(model, "medium") : NULL_TEXT} AS medium,
             ${wants("campaign", "combo") ? plain(model, "campaign") : NULL_TEXT} AS campaign,
             ${wants("content") ? plain(model, "content") : NULL_TEXT} AS content,
             ${wants("term") ? plain(model, "term") : NULL_TEXT} AS term,
             o.payment_type AS "paymentType", o.net_revenue::float8 AS "netRevenue", ${parcel.outcome} AS outcome
      FROM o LEFT JOIN order_attribution a ON a.business_id = ${businessId} AND a.shopify_order_id = o.shopify_order_id
      ${parcel.join}
      WHERE o.cancelled_at IS NULL
      GROUP BY o.id, 1, 2, 3, 4, 5, o.payment_type, o.net_revenue`),
    loadReturnRates(businessId),
    dimension === "campaign" ? adsByCampaign(businessId, range, ["meta", "google"], 10_000) : Promise.resolve([]),
  ]);

  const spendByName = new Map<string, number>();
  for (const c of campaigns) if (c.spend > 0) spendByName.set(norm(c.name), (spendByName.get(norm(c.name)) ?? 0) + c.spend);

  const groups = new Map<string, { key: Pick<UtmRow, "source" | "medium" | "campaign" | "content" | "term">; orders: OrderOutcome[] }>();
  for (const r of orderRows) {
    const key = { source: r.source, medium: r.medium, campaign: r.campaign, content: r.content, term: r.term };
    const id = JSON.stringify(key);
    const g = groups.get(id) ?? { key, orders: [] };
    g.orders.push({ paymentType: paymentTypeOf(r.paymentType), netRevenue: Number(r.netRevenue), outcome: r.outcome });
    groups.set(id, g);
  }

  let spendMatched = 0;
  const rows: UtmRow[] = [...groups.values()].map(({ key, orders }) => {
    const revenue = r2(orders.reduce((a, o) => a + o.netRevenue, 0));
    const kept = rates ? deliveredRevenue(orders, rates) : null;
    const spend = dimension === "campaign" && key.campaign && spendByName.has(key.campaign) ? r2(spendByName.get(key.campaign)!) : null;
    if (spend !== null) spendMatched += spend;
    return {
      ...key,
      orders: orders.length,
      revenue,
      keptRevenue: kept ? r2(kept.keptRevenue) : null,
      returnedOrders: kept?.orders.returned ?? 0,
      keptStatus: !kept ? "missing" : kept.estimated ? "estimated" : "calculated",
      spend,
      roas: spend ? r2(revenue / spend) : null,
      deliveredRoas: spend && kept ? ((v) => (v === null ? null : r2(v)))(deliveredRoas(kept.keptRevenue, spend)) : null,
    };
  });
  rows.sort((a, b) => b.revenue - a.revenue || a.orders - b.orders);
  const spendTotal = dimension === "campaign" ? r2([...spendByName.values()].reduce((a, v) => a + v, 0)) : null;
  return { rows, shipmentsImported: rates !== null, spendMatched: r2(spendMatched), spendTotal };
}

/** The label a row carries for the dimension asked for ("facebook / paid_social / spring-sale" for the combined view). */
export function utmLabel(row: Pick<UtmRow, "source" | "medium" | "campaign" | "content" | "term">, dimension: UtmDimension): string {
  const part = (v: string | null) => v ?? NOT_SET;
  if (dimension === "combo") return [row.source, row.medium, row.campaign].map(part).join(" / ");
  return part(row[dimension]);
}
