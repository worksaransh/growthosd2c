// Delivered ROAS: the revenue that actually stayed, divided by ad spend. A cash-on-delivery order that comes back (RTO) earned nothing, but the ad that
// brought it still cost money, so platform ROAS and even MER flatter a brand with a high return rate. Each order that stood counts as:
//   delivered  its whole net revenue (a linked parcel was delivered)
//   returned   nothing (a linked parcel came back)
//   open       net revenue x (1 - the return rate of delivered and returned parcels of the same payment type): a parcel still on its way, or one no
//              shipment file reaches yet. This part is an estimate and the tile says so.
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { loadParcels } from "@/lib/dashboard/rto-risk-data";
import { money } from "./formulas";
import { ORDERS } from "./sales";
import type { Window } from "./period";
import { fit } from "./rto-risk";

export type Outcome = "delivered" | "returned" | "open";
export type OrderOutcome = { paymentType: "cod" | "prepaid" | null; netRevenue: number; outcome: Outcome };
export type ReturnRates = { cod: number | null; prepaid: number | null; overall: number | null };

export type DeliveredRevenue = {
  /** Net revenue of orders that stood (what the rest of the app calls net revenue, less cancelled orders). */
  netRevenue: number;
  deliveredRevenue: number;
  returnedRevenue: number;
  /** Net revenue of orders with no outcome yet, and what we expect to keep of it. */
  openRevenue: number;
  openKept: number;
  /** Delivered plus the expected kept share of the open orders. */
  keptRevenue: number;
  orders: { delivered: number; returned: number; open: number };
  /** True when some of the figure rests on the return-rate estimate. */
  estimated: boolean;
};

const rateFor = (type: OrderOutcome["paymentType"], rates: ReturnRates): number | null => (type ? rates[type] : null) ?? rates.overall;

/** Pure: sums orders into the figures above. Null when an open order has no return rate to estimate with. */
export function deliveredRevenue(rows: readonly OrderOutcome[], rates: ReturnRates): DeliveredRevenue | null {
  const out: DeliveredRevenue = { netRevenue: 0, deliveredRevenue: 0, returnedRevenue: 0, openRevenue: 0, openKept: 0, keptRevenue: 0, orders: { delivered: 0, returned: 0, open: 0 }, estimated: false };
  for (const row of rows) {
    out.netRevenue += row.netRevenue;
    if (row.outcome === "delivered") { out.deliveredRevenue += row.netRevenue; out.orders.delivered += 1; }
    else if (row.outcome === "returned") { out.returnedRevenue += row.netRevenue; out.orders.returned += 1; }
    else {
      const rate = rateFor(row.paymentType, rates);
      if (rate === null) return null;
      out.openRevenue += row.netRevenue;
      out.openKept += row.netRevenue * (1 - rate);
      out.orders.open += 1;
    }
  }
  out.estimated = out.orders.open > 0;
  out.keptRevenue = out.deliveredRevenue + out.openKept;
  for (const key of ["netRevenue", "deliveredRevenue", "returnedRevenue", "openRevenue", "openKept", "keptRevenue"] as const) out[key] = money(out[key]);
  return out;
}

/** ROAS on kept revenue. Null without spend. */
export const deliveredRoas = (kept: number, spend: number): number | null => (spend > 0 ? kept / spend : null);

type Row = { paymentType: string | null; netRevenue: number; outcome: Outcome };

/** What each order's parcels say: returned if any parcel came back, else delivered if any was delivered, else open. Tied by the order number or Shopify id the shipment file names, or by tracking number. Joins an `o` from ORDERS(). */
export const PARCEL_OUTCOME = (businessId: string) => ({
  join: Prisma.sql`LEFT JOIN shipments s ON s.business_id = ${businessId} AND (
      lower(regexp_replace(o.order_number, '^#+', '')) = lower(s.order_ref) OR o.shopify_order_id = s.order_ref OR o.shopify_order_id = s.linked_order_id)`,
  outcome: Prisma.sql`CASE WHEN bool_or(s.status = 'rto') THEN 'returned' WHEN bool_or(s.status = 'delivered') THEN 'delivered' ELSE 'open' END`,
});

/** The share of finished parcels that came back, by payment type, from every delivered and returned parcel of the brand. Null when no parcel was ever imported. */
export async function loadReturnRates(businessId: string): Promise<ReturnRates | null> {
  const parcels = await loadParcels(businessId);
  if (parcels.length === 0) return null;
  const model = fit(parcels);
  const rate = (tally: { n: number; rto: number } | undefined) => (tally && tally.n > 0 ? tally.rto / tally.n : null);
  return { cod: rate(model.byType.get("cod")), prepaid: rate(model.byType.get("prepaid")), overall: rate(model.overall) };
}

export const paymentTypeOf = (type: string | null): OrderOutcome["paymentType"] => (type === "cod" || type === "prepaid" ? type : null);

/** Each order that stood in the window, with what its parcels say; the return rates come from every delivered and returned parcel of the brand. */
export async function loadDeliveredRevenue(businessId: string, w: Window): Promise<DeliveredRevenue | null> {
  const rates = await loadReturnRates(businessId);
  if (!rates) return null;
  const parcel = PARCEL_OUTCOME(businessId);
  const rows = await db.$queryRaw<Row[]>(Prisma.sql`
    WITH ${ORDERS(businessId, w)}
    SELECT o.payment_type AS "paymentType", o.net_revenue::float8 AS "netRevenue", ${parcel.outcome} AS outcome
    FROM o ${parcel.join}
    WHERE o.cancelled_at IS NULL
    GROUP BY o.id, o.payment_type, o.net_revenue`);
  return deliveredRevenue(rows.map((r) => ({ paymentType: paymentTypeOf(r.paymentType), netRevenue: Number(r.netRevenue), outcome: r.outcome })), rates);
}
