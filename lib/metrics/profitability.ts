// Contribution, worked out order by order. The orders placed in the period are the cohort; each one is given what it earned and
// what it cost, from whatever the imported reports say, and the costs the reports don't carry from the Cost Master rules. Every
// figure follows docs/metric-definitions.md ("Live profitability metrics").
//
//   Revenue       the order's net revenue (Shopify), less the net revenue of orders whose parcel came back to you (RTO): that
//                 money was never kept, even if Shopify still counts the order
//   Product cost  units × the SKU's cost on the day the order was placed (a store-wide product cost only for SKUs with none);
//                 none for an order that came back, since its goods return to stock
//   Per-order     packaging, warehouse and other rules, on every order that stood
//   Shipping      the courier's charge for the order's parcels where a report has one; else the Shipping rule (an estimate)
//   Return cost   the same, for orders that came back
//   Payment fees  the gateway's fee and GST on the order's payment where a report has one; else the payment-fee rule (an estimate),
//                 for orders paid online
//
// Parcels and payments are tied to orders when the figures are worked out (by order number, or Shopify's payment reference), so it
// doesn't matter which file came first. Marketing is a figure for the period and is not spread over orders here.
import { Prisma } from "@/generated/prisma/client";
import type { DateRange } from "@/lib/date-range";
import { db } from "@/lib/db";
import { money } from "./formulas";
import { eachDay, type Window } from "./period";
import { ORDERS } from "./sales";

/** SQL for the rule that applies to an order (its sales channel's, else the store-wide one, on the day it was placed). Fixed identifiers only. */
const orderRule = (businessId: string, type: string, alias: string, base: Prisma.Sql) => Prisma.sql`
  LEFT JOIN LATERAL (
    SELECT CASE WHEN cr.amount_type = 'fixed' THEN cr.value ELSE cr.value / 100 * ${base} END AS amount
    FROM cost_rules cr
    WHERE cr.business_id = ${businessId} AND cr.cost_type = ${type}
      AND cr.effective_from <= oc.day AND (cr.effective_to IS NULL OR cr.effective_to >= oc.day)
      AND (cr.scope = 'global' OR (cr.scope = 'channel' AND oc.source_channel IS NOT NULL AND lower(btrim(cr.scope_ref)) = lower(btrim(oc.source_channel))))
    ORDER BY (cr.scope = 'channel') DESC, cr.effective_from DESC
    LIMIT 1
  ) ${Prisma.raw(alias)} ON true`;

/**
 * Every order of the period with its parts: what it earned, what each cost came to, and whether each came from a report (actual),
 * from a rule (estimated) or is unknown. The one place that decides what an order's profit is; every query below starts from it.
 */
const PROFIT_ORDERS = (businessId: string, w: Window, timeZone: string) => Prisma.sql`
  ${ORDERS(businessId, w)},
  oc AS (
    SELECT o.*, (o.order_date AT TIME ZONE 'UTC' AT TIME ZONE ${timeZone})::date AS day,
           (o.cancelled_at IS NULL) AS stood, GREATEST(o.gross - o.discount_total, 0) AS items_value
    FROM o
  ),
  -- Each parcel is tied to one order, by equality joins (a hash join, however many parcels and orders there are): by the order number
  -- the report names, or by Shopify's own order id.
  ship_keys AS (
    SELECT sh.id AS shipment_id, oc.id AS order_id, oc.order_date, sh.status::text AS status,
           CASE WHEN sh.total_charges IS NOT NULL THEN sh.total_charges
                WHEN sh.forward_shipping_cost IS NULL AND sh.cod_fee IS NULL AND sh.rto_cost IS NULL AND sh.other_charges IS NULL THEN NULL
                ELSE COALESCE(sh.forward_shipping_cost, 0) + COALESCE(sh.cod_fee, 0) + COALESCE(sh.rto_cost, 0) + COALESCE(sh.other_charges, 0) END AS cost
    FROM shipments sh JOIN oc ON lower(regexp_replace(oc.order_number, '^#+', '')) = lower(sh.order_ref)
    WHERE sh.business_id = ${businessId} AND sh.order_ref IS NOT NULL
    UNION ALL
    SELECT sh.id, oc.id, oc.order_date, sh.status::text,
           CASE WHEN sh.total_charges IS NOT NULL THEN sh.total_charges
                WHEN sh.forward_shipping_cost IS NULL AND sh.cod_fee IS NULL AND sh.rto_cost IS NULL AND sh.other_charges IS NULL THEN NULL
                ELSE COALESCE(sh.forward_shipping_cost, 0) + COALESCE(sh.cod_fee, 0) + COALESCE(sh.rto_cost, 0) + COALESCE(sh.other_charges, 0) END
    FROM shipments sh JOIN oc ON oc.shopify_order_id = sh.order_ref
    WHERE sh.business_id = ${businessId} AND sh.order_ref IS NOT NULL
    UNION ALL
    SELECT sh.id, oc.id, oc.order_date, sh.status::text,
           CASE WHEN sh.total_charges IS NOT NULL THEN sh.total_charges
                WHEN sh.forward_shipping_cost IS NULL AND sh.cod_fee IS NULL AND sh.rto_cost IS NULL AND sh.other_charges IS NULL THEN NULL
                ELSE COALESCE(sh.forward_shipping_cost, 0) + COALESCE(sh.cod_fee, 0) + COALESCE(sh.rto_cost, 0) + COALESCE(sh.other_charges, 0) END
    FROM shipments sh JOIN oc ON oc.shopify_order_id = sh.linked_order_id
    WHERE sh.business_id = ${businessId} AND sh.linked_order_id IS NOT NULL
  ),
  ship AS (
    SELECT DISTINCT ON (shipment_id) order_id, status, cost FROM ship_keys ORDER BY shipment_id, order_date, order_id
  ),
  sa AS (
    SELECT order_id, COUNT(*) AS parcels, COUNT(cost) AS costed, COALESCE(SUM(cost), 0) AS cost, BOOL_OR(status = 'rto') AS rto FROM ship GROUP BY order_id
  ),
  -- Each successful payment is tied to one order: by the order number the gateway's report names, or by the payment reference Shopify prints.
  pay_keys AS (
    SELECT t.id AS txn_id, oc.id AS order_id, oc.order_date, t.gateway_fee AS fee, t.gateway_tax AS tax
    FROM transactions t JOIN oc ON lower(regexp_replace(oc.order_number, '^#+', '')) = lower(t.order_ref)
    WHERE t.business_id = ${businessId} AND t.status = 'success' AND t.order_ref IS NOT NULL
    UNION ALL
    SELECT t.id, oc.id, oc.order_date, t.gateway_fee, t.gateway_tax
    FROM transactions t JOIN oc ON oc.payment_reference = t.merchant_txn_id
    WHERE t.business_id = ${businessId} AND t.status = 'success' AND t.merchant_txn_id IS NOT NULL
    UNION ALL
    SELECT t.id, oc.id, oc.order_date, t.gateway_fee, t.gateway_tax
    FROM transactions t JOIN oc ON oc.payment_reference = t.gateway_transaction_id
    WHERE t.business_id = ${businessId} AND t.status = 'success'
  ),
  pay AS (
    SELECT DISTINCT ON (txn_id) order_id, fee, tax FROM pay_keys ORDER BY txn_id, order_date, order_id
  ),
  pa AS (
    SELECT order_id, COUNT(fee) AS fee_payments, COALESCE(SUM(fee), 0) + COALESCE(SUM(tax), 0) AS fee_total FROM pay GROUP BY order_id
  ),
  li AS (
    SELECT oi.order_id, oi.sku, oi.title, oi.quantity, (oi.unit_price * oi.quantity - oi.discount_amount) AS line_value,
           r.id AS rule_id, r.scope::text AS rule_scope,
           CASE WHEN r.id IS NULL THEN NULL
                WHEN r.amount_type = 'fixed' THEN r.value * oi.quantity
                ELSE r.value / 100 * (oi.unit_price * oi.quantity - oi.discount_amount) END AS cost
    FROM order_items oi
    JOIN oc ON oc.id = oi.order_id
    LEFT JOIN LATERAL (
      SELECT cr.id, cr.scope, cr.amount_type, cr.value FROM cost_rules cr
      WHERE cr.business_id = ${businessId} AND cr.cost_type = 'cogs'
        AND cr.effective_from <= oc.day AND (cr.effective_to IS NULL OR cr.effective_to >= oc.day)
        AND ((cr.scope = 'sku' AND oi.sku IS NOT NULL AND lower(btrim(cr.scope_ref)) = lower(btrim(oi.sku))) OR cr.scope = 'global')
      ORDER BY (cr.scope = 'sku') DESC, cr.effective_from DESC
      LIMIT 1
    ) r ON true
  ),
  la AS (
    SELECT order_id, SUM(line_value) AS line_value, SUM(quantity) AS units,
           COALESCE(SUM(cost) FILTER (WHERE rule_scope = 'sku'), 0) AS cogs_sku,
           COALESCE(SUM(cost) FILTER (WHERE rule_scope = 'global'), 0) AS cogs_fallback,
           COALESCE(SUM(line_value) FILTER (WHERE rule_id IS NULL), 0) AS uncosted_value,
           COALESCE(SUM(quantity) FILTER (WHERE rule_id IS NULL), 0) AS uncosted_units,
           COALESCE(SUM(line_value) FILTER (WHERE rule_scope = 'global'), 0) AS fallback_value
    FROM li GROUP BY order_id
  ),
  po AS (
    SELECT oc.id, oc.day, oc.stood, oc.payment_type, oc.shipping_state, oc.net_revenue, oc.total, oc.tax_total, oc.items_value,
           (oc.stood AND COALESCE(sa.rto, false)) AS rto,
           COALESCE(sa.parcels, 0) AS parcels, COALESCE(sa.costed, 0) AS costed_parcels, COALESCE(sa.cost, 0) AS parcel_cost,
           COALESCE(pa.fee_payments, 0) AS fee_payments, COALESCE(pa.fee_total, 0) AS fee_total,
           COALESCE(la.line_value, 0) AS line_value, COALESCE(la.units, 0) AS units,
           COALESCE(la.cogs_sku, 0) AS cogs_sku, COALESCE(la.cogs_fallback, 0) AS cogs_fallback,
           COALESCE(la.uncosted_value, 0) AS uncosted_value, COALESCE(la.uncosted_units, 0) AS uncosted_units, COALESCE(la.fallback_value, 0) AS fallback_value,
           r_pack.amount AS pack_rule, r_wh.amount AS wh_rule, r_oth.amount AS oth_rule,
           r_ship.amount AS ship_rule, r_rev.amount AS rev_rule, r_cod.amount AS cod_rule, r_fee.amount AS fee_rule
    FROM oc
    LEFT JOIN sa ON sa.order_id = oc.id
    LEFT JOIN pa ON pa.order_id = oc.id
    LEFT JOIN la ON la.order_id = oc.id
    ${orderRule(businessId, "packaging", "r_pack", Prisma.sql`oc.items_value`)}
    ${orderRule(businessId, "warehouse", "r_wh", Prisma.sql`oc.items_value`)}
    ${orderRule(businessId, "other", "r_oth", Prisma.sql`oc.items_value`)}
    ${orderRule(businessId, "shipping", "r_ship", Prisma.sql`oc.items_value`)}
    ${orderRule(businessId, "reverse_shipping", "r_rev", Prisma.sql`oc.items_value`)}
    ${orderRule(businessId, "cod_fee", "r_cod", Prisma.sql`oc.total`)}
    ${orderRule(businessId, "payment_fee", "r_fee", Prisma.sql`oc.total`)}
  ),
  pc AS (
    SELECT po.*,
      (po.stood AND NOT po.rto) AS kept,
      CASE WHEN po.stood AND NOT po.rto THEN po.net_revenue ELSE 0 END AS kept_revenue,
      CASE WHEN po.rto THEN po.net_revenue ELSE 0 END AS rto_revenue,
      CASE WHEN po.stood AND NOT po.rto THEN po.tax_total ELSE 0 END AS kept_tax,
      CASE WHEN po.stood AND NOT po.rto THEN po.cogs_sku ELSE 0 END AS cogs_actual,
      CASE WHEN po.stood AND NOT po.rto THEN po.cogs_fallback ELSE 0 END AS cogs_estimated,
      CASE WHEN po.stood AND NOT po.rto THEN po.uncosted_value ELSE 0 END AS cogs_missing_value,
      CASE WHEN po.stood AND NOT po.rto THEN po.line_value ELSE 0 END AS cogs_base_value,
      CASE WHEN po.stood AND NOT po.rto THEN po.units ELSE 0 END AS kept_units,
      CASE WHEN po.stood AND NOT po.rto THEN po.uncosted_units ELSE 0 END AS units_uncosted,
      CASE WHEN po.stood THEN COALESCE(po.pack_rule, 0) ELSE 0 END AS packaging,
      CASE WHEN po.stood THEN COALESCE(po.wh_rule, 0) ELSE 0 END AS warehouse,
      CASE WHEN po.stood THEN COALESCE(po.oth_rule, 0) ELSE 0 END AS other_cost,
      (po.stood AND po.pack_rule IS NULL) AS pack_missing,
      (po.stood AND po.wh_rule IS NULL) AS wh_missing,
      (po.stood AND po.oth_rule IS NULL) AS oth_missing,
      -- what the courier charged, where a report said
      CASE WHEN po.costed_parcels > 0 THEN po.parcel_cost ELSE 0 END AS ship_actual,
      -- what a rule says, where no report did (shipping and COD fee; return shipping too for an order that came back)
      CASE WHEN po.stood AND po.costed_parcels = 0
           THEN COALESCE(po.ship_rule, 0) + CASE WHEN po.rto THEN COALESCE(po.rev_rule, 0) ELSE 0 END + CASE WHEN po.payment_type = 'cod' THEN COALESCE(po.cod_rule, 0) ELSE 0 END
           ELSE 0 END AS ship_estimated,
      (po.stood AND po.costed_parcels = 0 AND po.ship_rule IS NOT NULL) AS ship_estimate_basis,
      (po.stood AND po.costed_parcels = 0 AND po.ship_rule IS NULL) AS ship_missing,
      CASE WHEN po.fee_payments > 0 THEN po.fee_total ELSE 0 END AS fee_actual,
      CASE WHEN po.stood AND po.payment_type = 'prepaid' AND po.fee_payments = 0 THEN COALESCE(po.fee_rule, 0) ELSE 0 END AS fee_estimated,
      (po.stood AND po.payment_type = 'prepaid') AS fee_applies,
      (po.stood AND po.payment_type = 'prepaid' AND po.fee_payments = 0 AND po.fee_rule IS NOT NULL) AS fee_estimate_basis,
      (po.stood AND po.payment_type = 'prepaid' AND po.fee_payments = 0 AND po.fee_rule IS NULL) AS fee_missing
    FROM po
  )`;

const f = (value: unknown): number => (value === null || value === undefined ? 0 : Number(value));
const r2 = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;

/** The sums over a set of orders that every breakdown shares. Money is summed in the database and rounded once, in `toProfit`. */
const PROFIT_COLUMNS = Prisma.sql`
  COUNT(*) FILTER (WHERE stood)::int AS stood,
  COUNT(*) FILTER (WHERE kept)::int AS kept,
  COUNT(*) FILTER (WHERE rto)::int AS rto,
  COUNT(*) FILTER (WHERE stood AND parcels > 0)::int AS parcel_orders,
  COALESCE(SUM(kept_units), 0)::float8 AS units,
  COALESCE(SUM(net_revenue), 0)::float8 AS net_revenue,
  COALESCE(SUM(rto_revenue), 0)::float8 AS rto_revenue,
  COALESCE(SUM(kept_revenue), 0)::float8 AS kept_revenue,
  COALESCE(SUM(kept_tax), 0)::float8 AS kept_tax,
  COALESCE(SUM(cogs_actual), 0)::float8 AS cogs_actual,
  COALESCE(SUM(cogs_estimated), 0)::float8 AS cogs_estimated,
  COALESCE(SUM(cogs_missing_value), 0)::float8 AS cogs_missing_value,
  COALESCE(SUM(cogs_base_value), 0)::float8 AS cogs_base_value,
  COALESCE(SUM(kept_units) - SUM(units_uncosted), 0)::float8 AS units_costed,
  COALESCE(SUM(packaging), 0)::float8 AS packaging,
  COALESCE(SUM(warehouse), 0)::float8 AS warehouse,
  COALESCE(SUM(other_cost), 0)::float8 AS other_cost,
  COUNT(*) FILTER (WHERE pack_missing)::int AS pack_missing,
  COUNT(*) FILTER (WHERE wh_missing)::int AS wh_missing,
  COUNT(*) FILTER (WHERE oth_missing)::int AS oth_missing,
  COALESCE(SUM(ship_actual) FILTER (WHERE NOT rto), 0)::float8 AS ship_actual,
  COALESCE(SUM(ship_estimated) FILTER (WHERE NOT rto), 0)::float8 AS ship_estimated,
  COUNT(*) FILTER (WHERE NOT rto AND costed_parcels > 0)::int AS ship_actual_orders,
  COUNT(*) FILTER (WHERE NOT rto AND ship_estimate_basis)::int AS ship_estimated_orders,
  COUNT(*) FILTER (WHERE NOT rto AND ship_missing)::int AS ship_missing_orders,
  COALESCE(SUM(ship_actual) FILTER (WHERE rto), 0)::float8 AS rto_actual,
  COALESCE(SUM(ship_estimated) FILTER (WHERE rto), 0)::float8 AS rto_estimated,
  COUNT(*) FILTER (WHERE rto AND costed_parcels > 0)::int AS rto_actual_orders,
  COUNT(*) FILTER (WHERE rto AND ship_estimate_basis)::int AS rto_estimated_orders,
  COUNT(*) FILTER (WHERE rto AND ship_missing)::int AS rto_missing_orders,
  COALESCE(SUM(fee_actual), 0)::float8 AS fee_actual,
  COALESCE(SUM(fee_estimated), 0)::float8 AS fee_estimated,
  COUNT(*) FILTER (WHERE fee_applies)::int AS fee_orders,
  COUNT(*) FILTER (WHERE fee_applies AND fee_payments > 0)::int AS fee_actual_orders,
  COUNT(*) FILTER (WHERE fee_estimate_basis)::int AS fee_estimated_orders,
  COUNT(*) FILTER (WHERE fee_missing)::int AS fee_missing_orders`;

type ProfitRow = Record<string, unknown>;

/** What one stretch of orders earned and cost, in the parts the screens show. Nothing here is marketing: that is a figure for the period. */
export type ProfitSummary = {
  /** Orders that stood, and of them, those whose parcel came back (RTO). */
  orders: number;
  keptOrders: number;
  rtoOrders: number;
  /** Orders that stood and have at least one parcel in an imported shipments report: how many can be known to have come back or not. */
  parcelOrders: number;
  /** Units on the orders that were kept. */
  units: number;
  netRevenue: number;
  /** The net revenue of orders whose parcel came back: taken out, because that money was never kept. */
  rtoRevenue: number;
  keptRevenue: number;
  /** GST printed on the kept orders: included in revenue, shown apart. */
  gst: number;
  cogs: {
    /** From the SKU's own cost. */
    actual: number;
    /** From the store-wide product cost, for SKUs with none. */
    estimated: number;
    /** What the lines with no cost at all sold for, and what all the lines sold for. */
    uncostedValue: number;
    baseValue: number;
    unitsCosted: number;
    units: number;
  };
  packaging: { cost: number; ordersWithout: number };
  warehouse: { cost: number; ordersWithout: number };
  other: { cost: number; ordersWithout: number };
  /** The courier's charges on orders that were kept. */
  shipping: { actual: number; estimated: number; actualOrders: number; estimatedOrders: number; missingOrders: number };
  /** The courier's charges, forward and back, on orders that came back. */
  rtoCost: { actual: number; estimated: number; actualOrders: number; estimatedOrders: number; missingOrders: number };
  paymentFees: { actual: number; estimated: number; orders: number; actualOrders: number; estimatedOrders: number; missingOrders: number };
};

function toProfit(row: ProfitRow): ProfitSummary {
  return {
    orders: f(row.stood),
    keptOrders: f(row.kept),
    rtoOrders: f(row.rto),
    parcelOrders: f(row.parcel_orders),
    units: f(row.units),
    netRevenue: r2(f(row.net_revenue)),
    rtoRevenue: r2(f(row.rto_revenue)),
    keptRevenue: r2(f(row.kept_revenue)),
    gst: r2(f(row.kept_tax)),
    cogs: {
      actual: r2(f(row.cogs_actual)),
      estimated: r2(f(row.cogs_estimated)),
      uncostedValue: r2(f(row.cogs_missing_value)),
      baseValue: r2(f(row.cogs_base_value)),
      unitsCosted: f(row.units_costed),
      units: f(row.units),
    },
    packaging: { cost: r2(f(row.packaging)), ordersWithout: f(row.pack_missing) },
    warehouse: { cost: r2(f(row.warehouse)), ordersWithout: f(row.wh_missing) },
    other: { cost: r2(f(row.other_cost)), ordersWithout: f(row.oth_missing) },
    shipping: { actual: r2(f(row.ship_actual)), estimated: r2(f(row.ship_estimated)), actualOrders: f(row.ship_actual_orders), estimatedOrders: f(row.ship_estimated_orders), missingOrders: f(row.ship_missing_orders) },
    rtoCost: { actual: r2(f(row.rto_actual)), estimated: r2(f(row.rto_estimated)), actualOrders: f(row.rto_actual_orders), estimatedOrders: f(row.rto_estimated_orders), missingOrders: f(row.rto_missing_orders) },
    paymentFees: { actual: r2(f(row.fee_actual)), estimated: r2(f(row.fee_estimated)), orders: f(row.fee_orders), actualOrders: f(row.fee_actual_orders), estimatedOrders: f(row.fee_estimated_orders), missingOrders: f(row.fee_missing_orders) },
  };
}

export const EMPTY_PROFIT: ProfitSummary = toProfit({});

export async function profitSummary(businessId: string, w: Window, timeZone: string): Promise<ProfitSummary> {
  const [row] = await db.$queryRaw<ProfitRow[]>(Prisma.sql`WITH ${PROFIT_ORDERS(businessId, w, timeZone)} SELECT ${PROFIT_COLUMNS} FROM pc`);
  return toProfit(row);
}

export type DailyProfit = ProfitSummary & { day: string };

/** One row per calendar day in the range, days with no orders included (as zeros), so a chart has no gaps. */
export async function profitByDay(businessId: string, w: Window, range: DateRange, timeZone: string): Promise<DailyProfit[]> {
  const rows = await db.$queryRaw<(ProfitRow & { day: string })[]>(Prisma.sql`
    WITH ${PROFIT_ORDERS(businessId, w, timeZone)}
    SELECT to_char(day, 'YYYY-MM-DD') AS day, ${PROFIT_COLUMNS} FROM pc GROUP BY day ORDER BY day`);
  const byDay = new Map(rows.map((row) => [row.day, toProfit(row)]));
  return eachDay(range).map((day) => ({ day, ...(byDay.get(day) ?? EMPTY_PROFIT) }));
}

export type ProfitSlice = ProfitSummary & { key: string };

/** The same figures for orders paid on delivery against orders paid up front (and the few whose payment method isn't known). */
export async function profitByPayment(businessId: string, w: Window, timeZone: string): Promise<ProfitSlice[]> {
  const rows = await db.$queryRaw<(ProfitRow & { key: string })[]>(Prisma.sql`
    WITH ${PROFIT_ORDERS(businessId, w, timeZone)}
    SELECT COALESCE(payment_type, 'unknown') AS key, ${PROFIT_COLUMNS} FROM pc WHERE stood GROUP BY 1 ORDER BY SUM(net_revenue) DESC, 1`);
  return rows.map((row) => ({ key: row.key, ...toProfit(row) }));
}

/** The same figures by the state the orders shipped to, biggest first. */
export async function profitByState(businessId: string, w: Window, timeZone: string, limit = 15): Promise<ProfitSlice[]> {
  const rows = await db.$queryRaw<(ProfitRow & { key: string })[]>(Prisma.sql`
    WITH ${PROFIT_ORDERS(businessId, w, timeZone)}
    SELECT COALESCE(NULLIF(btrim(shipping_state), ''), 'Unknown') AS key, ${PROFIT_COLUMNS} FROM pc WHERE stood GROUP BY 1 ORDER BY SUM(net_revenue) DESC, 1 LIMIT ${limit}`);
  return rows.map((row) => ({ key: row.key, ...toProfit(row) }));
}

export type ProductProfit = {
  key: string;
  sku: string | null;
  title: string | null;
  /** Units on orders that were kept, and units on orders that came back. */
  units: number;
  returnedUnits: number;
  /** What the product earned: its share of the kept orders' net revenue (after the discounts and refunds on those orders). */
  revenue: number;
  /** Product cost, split by where the cost came from, and what the lines with no cost sold for. */
  cogs: number;
  cogsEstimated: number;
  uncostedValue: number;
  /** Its share of each order's packaging, handling, shipping, return and payment costs, by what each line sold for. */
  packaging: number;
  shipping: number;
  rtoCost: number;
  paymentFees: number;
  /** Revenue less every one of those, before marketing. */
  contribution: number;
};

/**
 * Contribution by SKU, before marketing. Revenue and every per-order cost are shared among an order's lines in proportion to what
 * each line sold for, so the products add up to the same totals as the orders; a SKU's own product cost goes to that SKU alone.
 * An order that came back counts its units as returned, its shipping both ways as that product's return cost and no revenue. An order
 * that was cancelled has no revenue and no product cost, but what it still cost (a gateway fee, a parcel that went out) goes to the
 * products on it, so the products always add up to the same costs as the orders.
 */
export async function profitByProduct(businessId: string, w: Window, timeZone: string, limit = 200): Promise<ProductProfit[]> {
  const rows = await db.$queryRaw<
    { key: string; sku: string | null; title: string | null; units: number; returned_units: number; revenue: number; cogs: number; cogs_estimated: number; uncosted_value: number; packaging: number; shipping: number; rto_cost: number; payment_fees: number; contribution: number }[]
  >(Prisma.sql`
    WITH ${PROFIT_ORDERS(businessId, w, timeZone)},
    sh AS (
      SELECT li.*, pc.kept, pc.rto, pc.stood,
             CASE WHEN la.line_value > 0 THEN li.line_value / la.line_value WHEN la.units > 0 THEN li.quantity::numeric / la.units ELSE 0 END AS share,
             pc.kept_revenue, pc.packaging + pc.warehouse + pc.other_cost AS handling,
             CASE WHEN pc.rto THEN 0 ELSE pc.ship_actual + pc.ship_estimated END AS ship_cost,
             CASE WHEN pc.rto THEN pc.ship_actual + pc.ship_estimated ELSE 0 END AS return_cost,
             pc.fee_actual + pc.fee_estimated AS fees
      FROM li JOIN pc ON pc.id = li.order_id JOIN la ON la.order_id = li.order_id
    ),
    lines AS (
      SELECT COALESCE(NULLIF(btrim(sku), ''), NULLIF(btrim(title), ''), 'Unknown') AS key, MAX(NULLIF(btrim(sku), '')) AS sku, MAX(NULLIF(btrim(title), '')) AS title,
             COALESCE(SUM(quantity) FILTER (WHERE kept), 0) AS units, COALESCE(SUM(quantity) FILTER (WHERE rto), 0) AS returned_units,
             COALESCE(SUM(share * kept_revenue), 0) AS revenue,
             COALESCE(SUM(cost) FILTER (WHERE kept AND rule_scope = 'sku'), 0) AS cogs,
             COALESCE(SUM(cost) FILTER (WHERE kept AND rule_scope = 'global'), 0) AS cogs_estimated,
             COALESCE(SUM(line_value) FILTER (WHERE kept AND rule_id IS NULL), 0) AS uncosted_value,
             COALESCE(SUM(share * handling), 0) AS packaging,
             COALESCE(SUM(share * ship_cost), 0) AS shipping,
             COALESCE(SUM(share * return_cost), 0) AS rto_cost,
             COALESCE(SUM(share * fees), 0) AS payment_fees
      FROM sh GROUP BY 1
    )
    SELECT key, sku, title, units::float8, returned_units::float8, revenue::float8, cogs::float8, cogs_estimated::float8, uncosted_value::float8,
           packaging::float8, shipping::float8, rto_cost::float8, payment_fees::float8,
           (revenue - cogs - cogs_estimated - packaging - shipping - rto_cost - payment_fees)::float8 AS contribution
    FROM lines ORDER BY revenue DESC, key LIMIT ${limit}`);
  return rows.map((row) => ({
    key: row.key,
    sku: row.sku,
    title: row.title,
    units: f(row.units),
    returnedUnits: f(row.returned_units),
    revenue: r2(f(row.revenue)),
    cogs: r2(f(row.cogs)),
    cogsEstimated: r2(f(row.cogs_estimated)),
    uncostedValue: r2(f(row.uncosted_value)),
    packaging: r2(f(row.packaging)),
    shipping: r2(f(row.shipping)),
    rtoCost: r2(f(row.rto_cost)),
    paymentFees: r2(f(row.payment_fees)),
    contribution: r2(f(row.contribution)),
  }));
}

/** Which cost types the business has set at all, so a screen can say "not set" apart from "set, but nothing applied". */
export async function costTypesSet(businessId: string): Promise<Set<string>> {
  const rows = await db.costRule.findMany({ where: { businessId }, distinct: ["costType"], select: { costType: true } });
  return new Set(rows.map((row) => row.costType));
}

export { money };
