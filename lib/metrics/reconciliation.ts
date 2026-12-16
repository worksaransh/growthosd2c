// Shopify's orders set beside the courier's parcels and the gateway's payments, with every gap shown rather than smoothed over. Nothing
// here forces the three to agree: a count that disagrees is a finding. The orders placed in the period are the cohort; each is tied to its
// parcels and payments when the figures are worked out (by order number, Shopify's order id, or the payment reference Shopify prints, each
// parcel and payment to one order), so it doesn't matter which file was imported first. Parcels and payments with no order at all (in any
// period) are found from their own side.
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { Window } from "./period";

const RECON = (businessId: string, w: Window) => Prisma.sql`
  oc AS (
    SELECT id, order_number, shopify_order_id, payment_reference, payment_type, total, cancelled_at, order_date, refunded_total
    FROM orders WHERE business_id = ${businessId} AND order_date >= ${w.start} AND order_date < ${w.end}
  ),
  ship_keys AS (
    SELECT sh.id AS shipment_id, oc.id AS order_id, oc.order_date, sh.status::text AS status, sh.cod_amount
    FROM shipments sh JOIN oc ON lower(regexp_replace(oc.order_number, '^#+', '')) = lower(sh.order_ref)
    WHERE sh.business_id = ${businessId} AND sh.order_ref IS NOT NULL
    UNION ALL
    SELECT sh.id, oc.id, oc.order_date, sh.status::text, sh.cod_amount
    FROM shipments sh JOIN oc ON oc.shopify_order_id = sh.order_ref
    WHERE sh.business_id = ${businessId} AND sh.order_ref IS NOT NULL
    UNION ALL
    SELECT sh.id, oc.id, oc.order_date, sh.status::text, sh.cod_amount
    FROM shipments sh JOIN oc ON oc.shopify_order_id = sh.linked_order_id
    WHERE sh.business_id = ${businessId} AND sh.linked_order_id IS NOT NULL
  ),
  ship AS (SELECT DISTINCT ON (shipment_id) order_id, status, cod_amount FROM ship_keys ORDER BY shipment_id, order_date, order_id),
  sa AS (
    SELECT order_id, COUNT(*) AS parcels, COUNT(*) FILTER (WHERE status <> 'cancelled') AS live_parcels,
           COALESCE(BOOL_OR(status = 'delivered'), false) AS delivered,
           COALESCE(SUM(cod_amount) FILTER (WHERE status = 'delivered'), 0) AS cod_collected,
           COUNT(cod_amount) FILTER (WHERE status = 'delivered') AS cod_known
    FROM ship GROUP BY order_id
  ),
  pay_keys AS (
    SELECT t.id AS txn_id, oc.id AS order_id, oc.order_date, t.amount
    FROM transactions t JOIN oc ON lower(regexp_replace(oc.order_number, '^#+', '')) = lower(t.order_ref)
    WHERE t.business_id = ${businessId} AND t.status = 'success' AND t.order_ref IS NOT NULL
    UNION ALL
    SELECT t.id, oc.id, oc.order_date, t.amount
    FROM transactions t JOIN oc ON oc.payment_reference = t.merchant_txn_id
    WHERE t.business_id = ${businessId} AND t.status = 'success' AND t.merchant_txn_id IS NOT NULL
    UNION ALL
    SELECT t.id, oc.id, oc.order_date, t.amount
    FROM transactions t JOIN oc ON oc.payment_reference = t.gateway_transaction_id
    WHERE t.business_id = ${businessId} AND t.status = 'success'
  ),
  pay AS (SELECT DISTINCT ON (txn_id) order_id, amount FROM pay_keys ORDER BY txn_id, order_date, order_id),
  pa AS (SELECT order_id, COUNT(*) AS payments, COALESCE(SUM(amount), 0) AS paid FROM pay GROUP BY order_id),
  rc AS (
    SELECT oc.*, (oc.cancelled_at IS NULL) AS stood,
           COALESCE(sa.parcels, 0) AS parcels, COALESCE(sa.live_parcels, 0) AS live_parcels, COALESCE(sa.delivered, false) AS delivered,
           COALESCE(sa.cod_collected, 0) AS cod_collected, COALESCE(sa.cod_known, 0) AS cod_known,
           COALESCE(pa.payments, 0) AS payments, COALESCE(pa.paid, 0) AS paid
    FROM oc LEFT JOIN sa ON sa.order_id = oc.id LEFT JOIN pa ON pa.order_id = oc.id
  )`;

export type GapKind =
  | "order_no_parcel"
  | "order_no_payment"
  | "cancelled_but_paid"
  | "cancelled_but_shipped"
  | "double_payment"
  | "amount_differs"
  | "cod_amount_differs"
  | "parcel_no_order"
  | "payment_no_order";

export const GAP_KINDS: readonly GapKind[] = [
  "order_no_parcel",
  "order_no_payment",
  "cancelled_but_paid",
  "cancelled_but_shipped",
  "double_payment",
  "amount_differs",
  "cod_amount_differs",
  "parcel_no_order",
  "payment_no_order",
];

/** The gaps found from the orders' side: which orders each applies to. A tolerance of one rupee ignores rounding. */
const ORDER_GAPS: Record<Exclude<GapKind, "parcel_no_order" | "payment_no_order">, Prisma.Sql> = {
  order_no_parcel: Prisma.sql`stood AND live_parcels = 0`,
  order_no_payment: Prisma.sql`stood AND payment_type = 'prepaid' AND payments = 0`,
  cancelled_but_paid: Prisma.sql`NOT stood AND payments > 0 AND refunded_total < paid - 1`,
  cancelled_but_shipped: Prisma.sql`NOT stood AND live_parcels > 0`,
  double_payment: Prisma.sql`payments >= 2`,
  amount_differs: Prisma.sql`stood AND payment_type = 'prepaid' AND payments = 1 AND abs(paid - total) > 1`,
  cod_amount_differs: Prisma.sql`stood AND payment_type = 'cod' AND delivered AND cod_known > 0 AND abs(cod_collected - total) > 1`,
};

/** What each gap is and what it may mean, in words; and which report it needs. The page and the export both use these. */
export type Need = "parcels" | "payments";
export const GAP_INFO: Record<GapKind, { title: string; about: string; needs: Need }> = {
  order_no_parcel: {
    title: "Orders with no parcel",
    about: "Orders that stood but have no live parcel in the shipments report. Recent orders may simply not have shipped yet, or the report may not reach back to them.",
    needs: "parcels",
  },
  cancelled_but_shipped: {
    title: "Cancelled orders that have a parcel",
    about: "Orders cancelled in Shopify for which the shipments report has a parcel that wasn't itself cancelled.",
    needs: "parcels",
  },
  cod_amount_differs: {
    title: "Cash collected that differs from the order",
    about: "Cash-on-delivery orders whose parcel was delivered and whose collected amount is more than ₹1 away from the order total.",
    needs: "parcels",
  },
  parcel_no_order: {
    title: "Parcels with no order in Shopify's export",
    about: "Parcels picked up in the period whose order isn't in the imported orders at all (any period). Their order may predate the import, or the reference may be wrong.",
    needs: "parcels",
  },
  order_no_payment: {
    title: "Paid-online orders with no payment",
    about: "Orders Shopify marks as paid online with no successful payment in the gateway's report. The payment may fall outside the period the report covers, or have gone through another gateway.",
    needs: "payments",
  },
  cancelled_but_paid: {
    title: "Cancelled orders that were paid and not refunded",
    about: "Orders cancelled in Shopify for which the gateway collected money and Shopify records less than that as refunded. A refund may be due.",
    needs: "payments",
  },
  double_payment: {
    title: "Orders with more than one successful payment",
    about: "A buyer may have been charged twice, or a retry may have succeeded after the first attempt.",
    needs: "payments",
  },
  amount_differs: {
    title: "Payments that differ from the order",
    about: "Prepaid orders with one successful payment that is more than ₹1 away from the order total.",
    needs: "payments",
  },
  payment_no_order: {
    title: "Payments with no order in Shopify's export",
    about: "Successful payments made in the period that no imported order carries the reference of. Their order may predate the import.",
    needs: "payments",
  },
};


const f = (value: unknown): number => (value === null || value === undefined ? 0 : Number(value));
const r2 = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;

export type Gap = { count: number; amount: number };

export type ReconciliationSummary = {
  orders: { placed: number; stood: number; cancelled: number; prepaid: number; cod: number; value: number };
  /** Of the orders that stood. */
  withParcel: number;
  withPayment: number;
  parcels: { pickedUp: number; unmatched: number };
  payments: { successful: number; unmatched: number; amount: number };
  gaps: Record<GapKind, Gap>;
};

export const EMPTY_RECON: ReconciliationSummary = {
  orders: { placed: 0, stood: 0, cancelled: 0, prepaid: 0, cod: 0, value: 0 },
  withParcel: 0,
  withPayment: 0,
  parcels: { pickedUp: 0, unmatched: 0 },
  payments: { successful: 0, unmatched: 0, amount: 0 },
  gaps: Object.fromEntries(GAP_KINDS.map((kind) => [kind, { count: 0, amount: 0 }])) as Record<GapKind, Gap>,
};

/** Parcels picked up in the period that no order (in any period) is the one for. */
const PARCEL_ORPHANS = (businessId: string, w: Window) => Prisma.sql`
  parcel_orphans AS (
    SELECT sh.id, sh.awb, sh.order_ref, sh.courier, sh.status::text AS status, sh.shipped_at,
           CASE WHEN sh.total_charges IS NOT NULL THEN sh.total_charges
                WHEN sh.forward_shipping_cost IS NULL AND sh.cod_fee IS NULL AND sh.rto_cost IS NULL AND sh.other_charges IS NULL THEN NULL
                ELSE COALESCE(sh.forward_shipping_cost, 0) + COALESCE(sh.cod_fee, 0) + COALESCE(sh.rto_cost, 0) + COALESCE(sh.other_charges, 0) END AS cost
    FROM shipments sh
    WHERE sh.business_id = ${businessId} AND sh.shipped_at >= ${w.start} AND sh.shipped_at < ${w.end}
      AND (sh.order_ref IS NULL OR (
        NOT EXISTS (SELECT 1 FROM orders o WHERE o.business_id = sh.business_id AND lower(regexp_replace(o.order_number, '^#+', '')) = lower(sh.order_ref))
        AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.business_id = sh.business_id AND o.shopify_order_id = sh.order_ref)))
      AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.business_id = sh.business_id AND o.shopify_order_id = sh.linked_order_id)
  )`;

/** Successful payments made in the period that no order (in any period) is the one for. */
const PAYMENT_ORPHANS = (businessId: string, w: Window) => Prisma.sql`
  paid_in_window AS (
    SELECT t.id, t.order_ref, t.merchant_txn_id, t.gateway_transaction_id, t.amount, t.transacted_at, t.payment_method
    FROM transactions t WHERE t.business_id = ${businessId} AND t.status = 'success' AND t.transacted_at >= ${w.start} AND t.transacted_at < ${w.end}
  ),
  paid_matched AS (
    SELECT p.id FROM paid_in_window p JOIN orders o ON o.business_id = ${businessId} AND lower(regexp_replace(o.order_number, '^#+', '')) = lower(p.order_ref) WHERE p.order_ref IS NOT NULL
    UNION
    SELECT p.id FROM paid_in_window p JOIN orders o ON o.business_id = ${businessId} AND o.payment_reference = p.merchant_txn_id WHERE p.merchant_txn_id IS NOT NULL
    UNION
    SELECT p.id FROM paid_in_window p JOIN orders o ON o.business_id = ${businessId} AND o.payment_reference = p.gateway_transaction_id
  ),
  payment_orphans AS (SELECT p.* FROM paid_in_window p WHERE NOT EXISTS (SELECT 1 FROM paid_matched m WHERE m.id = p.id))`;

export async function reconciliationSummary(businessId: string, w: Window): Promise<ReconciliationSummary> {
  const gapColumns = Prisma.join(
    (Object.keys(ORDER_GAPS) as (keyof typeof ORDER_GAPS)[]).flatMap((kind) => [
      Prisma.sql`COUNT(*) FILTER (WHERE ${ORDER_GAPS[kind]})::int AS ${Prisma.raw(`"${kind}_n"`)}`,
      Prisma.sql`COALESCE(SUM(total) FILTER (WHERE ${ORDER_GAPS[kind]}), 0)::float8 AS ${Prisma.raw(`"${kind}_v"`)}`,
    ]),
  );
  const [orders, parcels, payments] = await Promise.all([
    db.$queryRaw<Record<string, unknown>[]>(Prisma.sql`
      WITH ${RECON(businessId, w)}
      SELECT COUNT(*)::int AS placed, COUNT(*) FILTER (WHERE stood)::int AS stood, COUNT(*) FILTER (WHERE NOT stood)::int AS cancelled,
             COUNT(*) FILTER (WHERE stood AND payment_type = 'prepaid')::int AS prepaid, COUNT(*) FILTER (WHERE stood AND payment_type = 'cod')::int AS cod,
             COALESCE(SUM(total) FILTER (WHERE stood), 0)::float8 AS value,
             COUNT(*) FILTER (WHERE stood AND live_parcels > 0)::int AS with_parcel, COUNT(*) FILTER (WHERE stood AND payments > 0)::int AS with_payment,
             ${gapColumns}
      FROM rc`),
    db.$queryRaw<{ picked_up: number; unmatched: number }[]>(Prisma.sql`
      WITH ${PARCEL_ORPHANS(businessId, w)}
      SELECT (SELECT COUNT(*) FROM shipments WHERE business_id = ${businessId} AND shipped_at >= ${w.start} AND shipped_at < ${w.end})::int AS picked_up,
             (SELECT COUNT(*) FROM parcel_orphans)::int AS unmatched`),
    db.$queryRaw<{ successful: number; unmatched: number; amount: number; unmatched_amount: number }[]>(Prisma.sql`
      WITH ${PAYMENT_ORPHANS(businessId, w)}
      SELECT (SELECT COUNT(*) FROM paid_in_window)::int AS successful, (SELECT COUNT(*) FROM payment_orphans)::int AS unmatched,
             (SELECT COALESCE(SUM(amount), 0) FROM paid_in_window)::float8 AS amount, (SELECT COALESCE(SUM(amount), 0) FROM payment_orphans)::float8 AS unmatched_amount`),
  ]);
  const o = orders[0];
  const gaps = { ...EMPTY_RECON.gaps };
  for (const kind of Object.keys(ORDER_GAPS) as (keyof typeof ORDER_GAPS)[]) gaps[kind] = { count: f(o[`${kind}_n`]), amount: r2(f(o[`${kind}_v`])) };
  gaps.parcel_no_order = { count: f(parcels[0]?.unmatched), amount: 0 };
  gaps.payment_no_order = { count: f(payments[0]?.unmatched), amount: r2(f(payments[0]?.unmatched_amount)) };
  return {
    orders: { placed: f(o.placed), stood: f(o.stood), cancelled: f(o.cancelled), prepaid: f(o.prepaid), cod: f(o.cod), value: r2(f(o.value)) },
    withParcel: f(o.with_parcel),
    withPayment: f(o.with_payment),
    parcels: { pickedUp: f(parcels[0]?.picked_up), unmatched: f(parcels[0]?.unmatched) },
    payments: { successful: f(payments[0]?.successful), unmatched: f(payments[0]?.unmatched), amount: r2(f(payments[0]?.amount)) },
    gaps,
  };
}

export type GapRow = {
  kind: GapKind;
  /** The order number, the parcel's AWB, or the payment's id. */
  ref: string;
  /** The order it names, for a parcel or payment that has none in Shopify's export. */
  orderRef: string | null;
  at: Date;
  amount: number | null;
  /** What disagrees, in a few words. */
  detail: string;
};

const rupees = (value: number): string => `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/** The rows behind one kind of gap, newest first. */
export async function reconciliationGaps(businessId: string, w: Window, kind: GapKind, limit = 100): Promise<GapRow[]> {
  if (kind === "parcel_no_order") {
    const rows = await db.$queryRaw<{ awb: string; order_ref: string | null; courier: string; status: string; shipped_at: Date; cost: unknown }[]>(Prisma.sql`
      WITH ${PARCEL_ORPHANS(businessId, w)}
      SELECT awb, order_ref, courier, status, shipped_at, cost FROM parcel_orphans ORDER BY shipped_at DESC, awb LIMIT ${limit}`);
    return rows.map((row) => ({
      kind,
      ref: row.awb,
      orderRef: row.order_ref,
      at: row.shipped_at,
      amount: row.cost === null ? null : f(row.cost),
      detail: `${row.courier}, ${row.status.replace("_", " ")}. ${row.order_ref ? `Names order ${row.order_ref}, which isn't in Shopify's export.` : "The report gives no order for it."}`,
    }));
  }
  if (kind === "payment_no_order") {
    const rows = await db.$queryRaw<{ id: string; order_ref: string | null; merchant_txn_id: string | null; gateway_transaction_id: string; amount: unknown; transacted_at: Date; payment_method: string | null }[]>(Prisma.sql`
      WITH ${PAYMENT_ORPHANS(businessId, w)}
      SELECT id, order_ref, merchant_txn_id, gateway_transaction_id, amount, transacted_at, payment_method FROM payment_orphans ORDER BY transacted_at DESC, id LIMIT ${limit}`);
    return rows.map((row) => ({
      kind,
      ref: row.gateway_transaction_id,
      orderRef: row.order_ref,
      at: row.transacted_at,
      amount: f(row.amount),
      detail: `${row.payment_method ?? "Payment"} made through the gateway. ${row.order_ref ? `Names order ${row.order_ref}, which isn't in Shopify's export.` : "No order in Shopify's export carries its payment reference."}`,
    }));
  }

  const rows = await db.$queryRaw<
    { order_number: string; order_date: Date; total: unknown; payment_type: string | null; live_parcels: number; payments: number; paid: unknown; cod_collected: unknown; refunded_total: unknown }[]
  >(Prisma.sql`
    WITH ${RECON(businessId, w)}
    SELECT order_number, order_date, total, payment_type, live_parcels, payments, paid, cod_collected, refunded_total
    FROM rc WHERE ${ORDER_GAPS[kind]} ORDER BY order_date DESC, order_number LIMIT ${limit}`);
  return rows.map((row) => {
    const total = f(row.total);
    const detail = {
      order_no_parcel: `${row.payment_type === "cod" ? "Cash on delivery" : "Paid online"}; no live parcel for it in the shipments report.`,
      order_no_payment: "Shopify says it was paid online; the gateway's report has no successful payment for it.",
      cancelled_but_paid: `Cancelled in Shopify, but ${rupees(f(row.paid))} was collected and ${rupees(f(row.refunded_total))} is recorded as refunded.`,
      cancelled_but_shipped: "Cancelled in Shopify, but a parcel for it is in the shipments report.",
      double_payment: `${row.payments} successful payments, ${rupees(f(row.paid))} in all, for an order of ${rupees(total)}.`,
      amount_differs: `Paid ${rupees(f(row.paid))} for an order of ${rupees(total)}.`,
      cod_amount_differs: `The courier collected ${rupees(f(row.cod_collected))} on delivery for an order of ${rupees(total)}.`,
    }[kind];
    return { kind, ref: row.order_number, orderRef: row.order_number, at: row.order_date, amount: total, detail };
  });
}
