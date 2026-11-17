// Sales numbers, straight from the orders in the database. Every figure follows docs/metric-definitions.md:
//   Gross revenue  = Σ unit price × quantity, for every order placed in the period
//   Discounts      = Σ the orders' discounts
//   Cancellations  = the value (items less discount) of orders that were cancelled
//   Refunds        = refunds on the orders that stood, counted up to what the order's items were worth after the discount
//   Net revenue    = Gross − Discounts − Cancellations − Refunds
// Shopify's "Refunded Amount" is the whole refund, shipping and tax included, but gross is items only. Counting all of it
// would take shipping out of revenue that never contained it (a fully refunded ₹400 order with ₹50 shipping would show −₹50),
// so an order's refund is capped at its items less its discount.
// Orders are placed in a period by the calendar day in the business's timezone. Money is summed in the database
// and only converted for display, so these agree with the paise.
import { Prisma } from "@/generated/prisma/client";
import type { DateRange } from "@/lib/date-range";
import { db } from "@/lib/db";
import { gapsWithin, type ImportCoverage } from "./coverage";
import { money } from "./formulas";
import { importedSpans } from "./import-spans";
import { eachDay, type Window } from "./period";

// The orders of the period, each with what its line items add up to. The one place that decides what "an order in
// the period" means; every query below starts from it.
export const ORDERS = (businessId: string, w: Window) => Prisma.sql`
  w AS (
    SELECT id, shopify_order_id, order_number, customer_id, cancelled_at, discount_total, refunded_total, shipping_total, tax_total, total,
           payment_type, payment_reference, source_channel, order_date, shipping_state, shipping_city, financial_status, fulfillment_status
    FROM orders
    WHERE business_id = ${businessId} AND order_date >= ${w.start} AND order_date < ${w.end}
  ),
  i AS (
    SELECT oi.order_id, SUM(oi.unit_price * oi.quantity) AS gross, SUM(oi.quantity) AS units, COUNT(*) AS lines
    FROM order_items oi JOIN w ON w.id = oi.order_id GROUP BY oi.order_id
  ),
  o0 AS (
    SELECT w.*, COALESCE(i.gross, 0) AS gross, COALESCE(i.units, 0) AS units, COALESCE(i.lines, 0) AS lines,
           LEAST(w.refunded_total, GREATEST(COALESCE(i.gross, 0) - w.discount_total, 0)) AS refund_counted
    FROM w LEFT JOIN i ON i.order_id = w.id
  ),
  o AS (
    SELECT o0.*, CASE WHEN o0.cancelled_at IS NOT NULL THEN 0 ELSE o0.gross - o0.discount_total - o0.refund_counted END AS net_revenue
    FROM o0
  )`;

const f = (value: unknown): number => (value === null || value === undefined ? 0 : Number(value));

export type SalesSummary = {
  orders: number;
  cancelledOrders: number;
  netOrders: number;
  gross: number;
  discounts: number;
  cancellations: number;
  refunds: number;
  netRevenue: number;
  units: number;
  shipping: number;
  taxes: number;
  codOrders: number;
  prepaidOrders: number;
};

type SummaryRow = Record<keyof Omit<SalesSummary, "netOrders" | "netRevenue">, number | null>;

const SUMMARY = Prisma.sql`
  COUNT(*)::int AS orders,
  COUNT(*) FILTER (WHERE cancelled_at IS NOT NULL)::int AS "cancelledOrders",
  COALESCE(SUM(gross), 0)::float8 AS gross,
  COALESCE(SUM(discount_total), 0)::float8 AS discounts,
  COALESCE(SUM(gross - discount_total) FILTER (WHERE cancelled_at IS NOT NULL), 0)::float8 AS cancellations,
  COALESCE(SUM(refund_counted) FILTER (WHERE cancelled_at IS NULL), 0)::float8 AS refunds,
  COALESCE(SUM(units) FILTER (WHERE cancelled_at IS NULL), 0)::float8 AS units,
  COALESCE(SUM(shipping_total) FILTER (WHERE cancelled_at IS NULL), 0)::float8 AS shipping,
  COALESCE(SUM(tax_total) FILTER (WHERE cancelled_at IS NULL), 0)::float8 AS taxes,
  COUNT(*) FILTER (WHERE cancelled_at IS NULL AND payment_type = 'cod')::int AS "codOrders",
  COUNT(*) FILTER (WHERE cancelled_at IS NULL AND payment_type = 'prepaid')::int AS "prepaidOrders"`;

const EMPTY_ROW: SummaryRow = {
  orders: 0, cancelledOrders: 0, gross: 0, discounts: 0, cancellations: 0, refunds: 0, units: 0, shipping: 0, taxes: 0, codOrders: 0, prepaidOrders: 0,
};

function summarize(row: SummaryRow): SalesSummary {
  const parts = { gross: money(f(row.gross)), discounts: money(f(row.discounts)), cancellations: money(f(row.cancellations)), refunds: money(f(row.refunds)) };
  return {
    orders: f(row.orders),
    cancelledOrders: f(row.cancelledOrders),
    netOrders: f(row.orders) - f(row.cancelledOrders),
    ...parts,
    netRevenue: money(parts.gross - parts.discounts - parts.cancellations - parts.refunds),
    units: f(row.units),
    shipping: money(f(row.shipping)),
    taxes: money(f(row.taxes)),
    codOrders: f(row.codOrders),
    prepaidOrders: f(row.prepaidOrders),
  };
}

/**
 * What customers paid for personalization or engraving in the period, at the price paid (GST included), from the lines of every order placed (cancelled
 * ones too, since the cancellation line takes them off again). Shopify sells it as a product line ("Personalization Charge"); read as a product it would
 * be counted as goods sold, and the P&L shows it as its own revenue line instead.
 */
export async function personalizationRevenue(businessId: string, w: Window): Promise<number> {
  const [row] = await db.$queryRaw<{ amount: number | null }[]>(Prisma.sql`
    WITH ${ORDERS(businessId, w)}
    SELECT COALESCE(SUM(oi.unit_price * oi.quantity), 0)::float8 AS amount
    FROM order_items oi JOIN o ON o.id = oi.order_id
    WHERE oi.title ~* '^(personali[sz]ation|engraving)'`);
  return money(f(row?.amount));
}

export async function salesSummary(businessId: string, w: Window): Promise<SalesSummary> {
  const [row] = await db.$queryRaw<SummaryRow[]>(Prisma.sql`WITH ${ORDERS(businessId, w)} SELECT ${SUMMARY} FROM o`);
  return summarize(row);
}

export type DailySales = SalesSummary & { day: string };

/** One row per calendar day in the range, days with no orders included (as zeros), so a chart has no gaps. */
export async function salesByDay(businessId: string, w: Window, range: DateRange, timeZone: string): Promise<DailySales[]> {
  const rows = await db.$queryRaw<(SummaryRow & { day: string })[]>(Prisma.sql`
    WITH ${ORDERS(businessId, w)}
    SELECT to_char((order_date AT TIME ZONE 'UTC' AT TIME ZONE ${timeZone})::date, 'YYYY-MM-DD') AS day, ${SUMMARY}
    FROM o GROUP BY 1 ORDER BY 1`);
  const byDay = new Map(rows.map((row) => [row.day, summarize(row)]));
  const empty = summarize(EMPTY_ROW);
  return eachDay(range).map((day) => ({ day, ...(byDay.get(day) ?? empty) }));
}

export type Slice = { key: string; orders: number; netRevenue: number; units: number };

type SliceRow = { key: string; orders: number; netRevenue: number; units: number };
const toSlice = (row: SliceRow): Slice => ({ key: row.key, orders: f(row.orders), netRevenue: money(f(row.netRevenue)), units: f(row.units) });

/** Orders that stood, split by payment type (cod / prepaid / unknown). */
export async function salesByPayment(businessId: string, w: Window): Promise<Slice[]> {
  const rows = await db.$queryRaw<SliceRow[]>(Prisma.sql`
    WITH ${ORDERS(businessId, w)}
    SELECT COALESCE(payment_type, 'unknown') AS key, COUNT(*)::int AS orders, COALESCE(SUM(net_revenue), 0)::float8 AS "netRevenue", COALESCE(SUM(units), 0)::float8 AS units
    FROM o WHERE cancelled_at IS NULL GROUP BY 1 ORDER BY 3 DESC`);
  return rows.map(toSlice);
}

/** Orders that stood, by the state they shipped to. */
export async function salesByState(businessId: string, w: Window, limit = 10): Promise<Slice[]> {
  const rows = await db.$queryRaw<SliceRow[]>(Prisma.sql`
    WITH ${ORDERS(businessId, w)}
    SELECT COALESCE(NULLIF(shipping_state, ''), 'Unknown') AS key, COUNT(*)::int AS orders, COALESCE(SUM(net_revenue), 0)::float8 AS "netRevenue", COALESCE(SUM(units), 0)::float8 AS units
    FROM o WHERE cancelled_at IS NULL GROUP BY 1 ORDER BY 3 DESC LIMIT ${limit}`);
  return rows.map(toSlice);
}

export type StatusCount = { key: string; orders: number };

/** All orders by their payment status as Shopify names it ("paid", "pending", "refunded"...), with cancelled ones counted under "cancelled". */
export async function ordersByStatus(businessId: string, w: Window): Promise<StatusCount[]> {
  const rows = await db.$queryRaw<StatusCount[]>(Prisma.sql`
    WITH ${ORDERS(businessId, w)}
    SELECT CASE WHEN cancelled_at IS NOT NULL THEN 'cancelled' WHEN financial_status = '' THEN 'unknown' ELSE financial_status END AS key, COUNT(*)::int AS orders
    FROM o GROUP BY 1 ORDER BY 2 DESC`);
  return rows.map((row) => ({ key: row.key, orders: f(row.orders) }));
}

export type ProductSales = {
  key: string;
  sku: string | null;
  title: string | null;
  units: number;
  orders: number;
  gross: number;
  discounts: number;
  netOfDiscounts: number;
};

/** What sold, by SKU (or by name when an order line has no SKU), counting orders that stood. Before refunds, which Shopify only gives per order. */
export async function salesByProduct(businessId: string, w: Window, limit = 20): Promise<ProductSales[]> {
  const rows = await db.$queryRaw<{ key: string; sku: string | null; title: string | null; units: number; orders: number; gross: number; discounts: number }[]>(Prisma.sql`
    WITH ${ORDERS(businessId, w)}
    SELECT COALESCE(NULLIF(oi.sku, ''), NULLIF(oi.title, ''), 'Unknown') AS key, MAX(NULLIF(oi.sku, '')) AS sku, MAX(oi.title) AS title,
           SUM(oi.quantity)::float8 AS units, COUNT(DISTINCT oi.order_id)::int AS orders,
           SUM(oi.unit_price * oi.quantity)::float8 AS gross, SUM(oi.discount_amount)::float8 AS discounts
    FROM order_items oi JOIN o ON o.id = oi.order_id
    WHERE o.cancelled_at IS NULL
    GROUP BY 1 ORDER BY (SUM(oi.unit_price * oi.quantity) - SUM(oi.discount_amount)) DESC LIMIT ${limit}`);
  return rows.map((row) => ({
    key: row.key,
    sku: row.sku,
    title: row.title,
    units: f(row.units),
    orders: f(row.orders),
    gross: money(f(row.gross)),
    discounts: money(f(row.discounts)),
    netOfDiscounts: money(f(row.gross) - f(row.discounts)),
  }));
}

/** What ALL the products add up to in the period (orders that stood), so a "top 8" list can show each row's share of the real total, not of the eight. */
export async function productTotals(businessId: string, w: Window): Promise<{ netOfDiscounts: number; units: number }> {
  const [row] = await db.$queryRaw<{ gross: number | null; discounts: number | null; units: number | null }[]>(Prisma.sql`
    WITH ${ORDERS(businessId, w)}
    SELECT SUM(oi.unit_price * oi.quantity)::float8 AS gross, SUM(oi.discount_amount)::float8 AS discounts, SUM(oi.quantity)::float8 AS units
    FROM order_items oi JOIN o ON o.id = oi.order_id WHERE o.cancelled_at IS NULL`);
  return { netOfDiscounts: money(f(row?.gross) - f(row?.discounts)), units: f(row?.units) };
}

export type CustomerSummary = {
  customers: number;
  newCustomers: number;
  returningCustomers: number;
  repeatCustomers: number;
  /** Orders that stood but carry no email or phone, so the buyer can't be told apart. */
  anonymousOrders: number;
};

/**
 * Who bought in the period (orders that stood, with a known buyer). "New" means no earlier order that stood in the imported
 * history, so the figure is only as complete as the history that was uploaded. "Repeat" means two or more orders in all.
 */
export async function customerSummary(businessId: string, w: Window): Promise<CustomerSummary> {
  const [row] = await db.$queryRaw<{ customers: number; newCustomers: number; repeatCustomers: number; anonymousOrders: number }[]>(Prisma.sql`
    WITH ${ORDERS(businessId, w)},
    buyers AS (SELECT DISTINCT customer_id FROM o WHERE cancelled_at IS NULL AND customer_id IS NOT NULL),
    history AS (
      SELECT x.customer_id, COUNT(*) AS n FROM orders x JOIN buyers b ON b.customer_id = x.customer_id
      WHERE x.cancelled_at IS NULL GROUP BY x.customer_id
    )
    SELECT (SELECT COUNT(*) FROM buyers)::int AS customers,
           (SELECT COUNT(*) FROM buyers b WHERE NOT EXISTS (
              SELECT 1 FROM orders x WHERE x.customer_id = b.customer_id AND x.cancelled_at IS NULL AND x.order_date < ${w.start}
           ))::int AS "newCustomers",
           (SELECT COUNT(*) FROM history WHERE n >= 2)::int AS "repeatCustomers",
           (SELECT COUNT(*) FROM o WHERE cancelled_at IS NULL AND customer_id IS NULL)::int AS "anonymousOrders"`);
  const customers = f(row.customers);
  const newCustomers = f(row.newCustomers);
  return { customers, newCustomers, returningCustomers: customers - newCustomers, repeatCustomers: f(row.repeatCustomers), anonymousOrders: f(row.anonymousOrders) };
}

export type OrderRow = {
  id: string;
  orderNumber: string;
  placedAt: Date;
  customer: string | null;
  email: string | null;
  paymentType: string;
  state: string;
  city: string;
  financialStatus: string;
  fulfillmentStatus: string;
  cancelled: boolean;
  units: number;
  gross: number;
  discount: number;
  shipping: number;
  taxes: number;
  total: number;
  /** The refund as Shopify prints it (shipping and tax included). */
  refunded: number;
  /** The part of it that is taken off the items' value: what net revenue uses. */
  refundCounted: number;
  netRevenue: number;
};

type OrderSqlRow = {
  id: string;
  order_number: string;
  order_date: Date;
  name: string | null;
  email: string | null;
  payment_type: string | null;
  shipping_state: string | null;
  shipping_city: string | null;
  financial_status: string;
  fulfillment_status: string;
  cancelled: boolean;
  units: number;
  gross: number;
  discount_total: number;
  shipping_total: number;
  tax_total: number;
  total: number;
  refunded_total: number;
  refund_counted: number;
  net_revenue: number;
};

/** The orders themselves, newest first. Buyers' names and emails are only included when `personal` is set. */
export async function orderList(businessId: string, w: Window, options: { limit: number; offset?: number; personal: boolean }): Promise<OrderRow[]> {
  const rows = await db.$queryRaw<OrderSqlRow[]>(Prisma.sql`
    WITH ${ORDERS(businessId, w)}
    SELECT o.id, o.order_number, o.order_date, c.name, c.email, o.payment_type, o.shipping_state, o.shipping_city, o.financial_status, o.fulfillment_status,
           (o.cancelled_at IS NOT NULL) AS cancelled, o.units::float8 AS units, o.gross::float8 AS gross, o.discount_total::float8, o.shipping_total::float8,
           o.tax_total::float8, o.total::float8, o.refunded_total::float8, o.refund_counted::float8, o.net_revenue::float8
    FROM o LEFT JOIN customers c ON c.id = o.customer_id
    ORDER BY o.order_date DESC, o.id LIMIT ${options.limit} OFFSET ${options.offset ?? 0}`);
  return rows.map((row) => ({
    id: row.id,
    orderNumber: row.order_number,
    placedAt: row.order_date,
    customer: options.personal ? row.name : null,
    email: options.personal ? row.email : null,
    paymentType: row.payment_type ?? "unknown",
    state: row.shipping_state ?? "",
    city: row.shipping_city ?? "",
    financialStatus: row.financial_status,
    fulfillmentStatus: row.fulfillment_status,
    cancelled: row.cancelled,
    units: f(row.units),
    gross: money(f(row.gross)),
    discount: money(f(row.discount_total)),
    shipping: money(f(row.shipping_total)),
    taxes: money(f(row.tax_total)),
    total: money(f(row.total)),
    refunded: money(f(row.refunded_total)),
    refundCounted: money(f(row.refund_counted)),
    netRevenue: money(f(row.net_revenue)),
  }));
}

export type OrderCoverage = ImportCoverage;

/**
 * The first and last day orders exist for (in the business's timezone), and the days in between that no imported file
 * covered, so a period that goes beyond them or across them is flagged as partial instead of passing for a quiet one.
 */
export async function orderCoverage(businessId: string, timeZone: string): Promise<OrderCoverage> {
  const [row] = await db.$queryRaw<{ from: string | null; to: string | null }[]>(Prisma.sql`
    SELECT to_char((MIN(order_date) AT TIME ZONE 'UTC' AT TIME ZONE ${timeZone})::date, 'YYYY-MM-DD') AS "from",
           to_char((MAX(order_date) AT TIME ZONE 'UTC' AT TIME ZONE ${timeZone})::date, 'YYYY-MM-DD') AS "to"
    FROM orders WHERE business_id = ${businessId}`);
  if (!row?.from || !row.to) return null;
  return { from: row.from, to: row.to, gaps: gapsWithin(await importedSpans(businessId, ["shopify"], ["orders"]), row.from, row.to) };
}

export type CustomerRow = {
  id: string;
  name: string | null;
  email: string | null;
  orders: number;
  netRevenue: number;
  units: number;
  firstOrderAt: Date | null;
  lifetimeOrders: number;
  isNew: boolean;
};

/** People who bought in the period, biggest spenders first, with how much they've bought over all the imported history. */
export async function customerList(businessId: string, w: Window, limit: number): Promise<CustomerRow[]> {
  const rows = await db.$queryRaw<
    { id: string; name: string | null; email: string | null; orders: number; net: number; units: number; first_order: Date | null; lifetime: number }[]
  >(Prisma.sql`
    WITH ${ORDERS(businessId, w)},
    buyers AS (
      SELECT customer_id, COUNT(*)::int AS orders, SUM(net_revenue) AS net, SUM(units) AS units
      FROM o WHERE cancelled_at IS NULL AND customer_id IS NOT NULL GROUP BY customer_id
    )
    SELECT c.id, c.name, c.email, b.orders, b.net::float8 AS net, b.units::float8 AS units,
           (SELECT MIN(x.order_date) FROM orders x WHERE x.customer_id = c.id AND x.cancelled_at IS NULL) AS first_order,
           (SELECT COUNT(*) FROM orders x WHERE x.customer_id = c.id AND x.cancelled_at IS NULL)::int AS lifetime
    FROM buyers b JOIN customers c ON c.id = b.customer_id
    ORDER BY b.net DESC, c.id LIMIT ${limit}`);
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    email: row.email,
    orders: f(row.orders),
    netRevenue: money(f(row.net)),
    units: f(row.units),
    firstOrderAt: row.first_order,
    lifetimeOrders: f(row.lifetime),
    isNew: row.first_order !== null && row.first_order >= w.start,
  }));
}

export type RefundSummary = { netOrders: number; refundedOrders: number; refundValue: number };

/** How many of the orders that stood had money refunded, and how much (the same capped amount the net revenue uses). */
export async function refundSummary(businessId: string, w: Window): Promise<RefundSummary> {
  const [row] = await db.$queryRaw<{ netOrders: number; refundedOrders: number; refundValue: number }[]>(Prisma.sql`
    WITH ${ORDERS(businessId, w)}
    SELECT COUNT(*) FILTER (WHERE cancelled_at IS NULL)::int AS "netOrders",
           COUNT(*) FILTER (WHERE cancelled_at IS NULL AND refund_counted > 0)::int AS "refundedOrders",
           COALESCE(SUM(refund_counted) FILTER (WHERE cancelled_at IS NULL), 0)::float8 AS "refundValue"
    FROM o`);
  return { netOrders: f(row.netOrders), refundedOrders: f(row.refundedOrders), refundValue: money(f(row.refundValue)) };
}
