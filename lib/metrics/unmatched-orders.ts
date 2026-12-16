// Orders that stood but have no parcel in any courier report: the orders the P&L can't know came back, so its RTO line is a minimum.
// A parcel is tied to an order exactly the way the profit statement ties it (profitability.ts): by the order number the report names, by
// Shopify's own order id in the report's order reference, or by the Shopify order id a tracking-number link filled in (lib/orders/link.ts).
// An order none of those reach is listed. Nothing is matched by guess (name, phone, amount or date), so the count here is the same count
// the statement calls "orders with no parcel in the report".
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { money } from "./formulas";
import { ORDERS } from "./sales";
import type { Window } from "./period";

export type PaymentMode = "cod" | "prepaid" | null;

/** What Shopify itself says about the order's shipping: facts, not a guess at why no parcel is in the report. */
export type ShopifyShipping = "not_shipped" | "tracking_not_in_report" | "fulfilled_no_tracking" | "unknown";

export type UnmatchedOrder = {
  orderNumber: string;
  shopifyOrderId: string;
  orderDate: Date;
  /** Whole days from the order date to now. */
  ageDays: number;
  paymentMode: PaymentMode;
  /** The order's net revenue, the figure the P&L takes out if the parcel turns out to have come back. */
  netRevenue: number;
  shipping: ShopifyShipping;
  trackingNumbers: string | null;
};

export type UnmatchedOrders = {
  /** Every order that stood in the window with no parcel, not only the ones in `rows`. */
  orders: number;
  netRevenue: number;
  byPayment: { cod: { orders: number; netRevenue: number }; prepaid: { orders: number; netRevenue: number }; unknown: { orders: number; netRevenue: number } };
  /** Oldest first, at most `limit`. */
  rows: UnmatchedOrder[];
};

type Row = { orderNumber: string; shopifyOrderId: string; orderDate: Date; paymentType: string | null; netRevenue: unknown; fulfillmentStatus: string | null; trackingNumbers: string | null };

const NO_PARCEL = (businessId: string) => Prisma.sql`
  o.cancelled_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM shipments sh WHERE sh.business_id = ${businessId} AND sh.order_ref IS NOT NULL AND lower(regexp_replace(o.order_number, '^#+', '')) = lower(sh.order_ref))
  AND NOT EXISTS (SELECT 1 FROM shipments sh WHERE sh.business_id = ${businessId} AND sh.order_ref IS NOT NULL AND o.shopify_order_id = sh.order_ref)
  AND NOT EXISTS (SELECT 1 FROM shipments sh WHERE sh.business_id = ${businessId} AND sh.linked_order_id IS NOT NULL AND o.shopify_order_id = sh.linked_order_id)`;

const paymentOf = (type: string | null): PaymentMode => (type === "cod" || type === "prepaid" ? type : null);

/** What Shopify's own record says about the order's shipping (pure, so the wording rests on a tested rule). */
export function shopifyShipping(fulfillmentStatus: string | null, trackingNumbers: string | null): ShopifyShipping {
  const status = (fulfillmentStatus ?? "").trim().toLowerCase();
  const hasTracking = !!trackingNumbers && trackingNumbers.trim() !== "";
  if (status === "" || status === "unfulfilled") return hasTracking ? "tracking_not_in_report" : "not_shipped";
  if (status === "fulfilled" || status === "partial" || status === "partially_fulfilled") return hasTracking ? "tracking_not_in_report" : "fulfilled_no_tracking";
  return hasTracking ? "tracking_not_in_report" : "unknown";
}

export const SHIPPING_TEXT: Record<ShopifyShipping, string> = {
  not_shipped: "Not shipped yet, per Shopify",
  tracking_not_in_report: "Shopify has a tracking number; no courier report has it",
  fulfilled_no_tracking: "Marked fulfilled in Shopify with no tracking number",
  unknown: "Shopify's shipping status isn't one this screen knows",
};

export async function unmatchedOrders(businessId: string, w: Window, limit = 500, now: Date = new Date()): Promise<UnmatchedOrders> {
  const [totals] = await db.$queryRaw<{ orders: number; revenue: unknown; cod: number; cod_revenue: unknown; prepaid: number; prepaid_revenue: unknown }[]>(Prisma.sql`
    WITH ${ORDERS(businessId, w)}
    SELECT COUNT(*)::int AS orders, COALESCE(SUM(o.net_revenue), 0) AS revenue,
           COUNT(*) FILTER (WHERE o.payment_type = 'cod')::int AS cod, COALESCE(SUM(o.net_revenue) FILTER (WHERE o.payment_type = 'cod'), 0) AS cod_revenue,
           COUNT(*) FILTER (WHERE o.payment_type = 'prepaid')::int AS prepaid, COALESCE(SUM(o.net_revenue) FILTER (WHERE o.payment_type = 'prepaid'), 0) AS prepaid_revenue
    FROM o WHERE ${NO_PARCEL(businessId)}`);
  const rows = await db.$queryRaw<Row[]>(Prisma.sql`
    WITH ${ORDERS(businessId, w)}
    SELECT o.order_number AS "orderNumber", o.shopify_order_id AS "shopifyOrderId", o.order_date AS "orderDate", o.payment_type AS "paymentType",
           o.net_revenue AS "netRevenue", o.fulfillment_status AS "fulfillmentStatus", ord.tracking_numbers AS "trackingNumbers"
    FROM o JOIN orders ord ON ord.id = o.id
    WHERE ${NO_PARCEL(businessId)}
    ORDER BY o.order_date ASC, o.order_number
    LIMIT ${limit}`);
  const total = Number(totals?.orders ?? 0);
  const revenue = money(Number(totals?.revenue ?? 0));
  const cod = { orders: Number(totals?.cod ?? 0), netRevenue: money(Number(totals?.cod_revenue ?? 0)) };
  const prepaid = { orders: Number(totals?.prepaid ?? 0), netRevenue: money(Number(totals?.prepaid_revenue ?? 0)) };
  return {
    orders: total,
    netRevenue: revenue,
    byPayment: { cod, prepaid, unknown: { orders: total - cod.orders - prepaid.orders, netRevenue: money(revenue - cod.netRevenue - prepaid.netRevenue) } },
    rows: rows.map((r) => ({
      orderNumber: r.orderNumber,
      shopifyOrderId: r.shopifyOrderId,
      orderDate: r.orderDate,
      ageDays: Math.max(0, Math.floor((now.getTime() - r.orderDate.getTime()) / 86_400_000)),
      paymentMode: paymentOf(r.paymentType),
      netRevenue: money(Number(r.netRevenue)),
      shipping: shopifyShipping(r.fulfillmentStatus, r.trackingNumbers),
      trackingNumbers: r.trackingNumbers && r.trackingNumbers.trim() !== "" ? r.trackingNumbers.trim() : null,
    })),
  };
}
