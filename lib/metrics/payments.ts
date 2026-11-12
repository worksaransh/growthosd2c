// Payment figures, straight from the gateway's records in the database. Every figure follows docs/metric-definitions.md.
//
// A payment counts in the period of the day it was MADE (in the business's time zone); a refund in the period of the day it
// was refunded; a payout in the period of the day it was settled. So "refunds in October" can be for payments made in
// September, and the screens say which is which. What a report did not carry is null (not zero): fees are summed only over
// the payments that came with one, and the screens say how many that is.
//
// A payment is tied to its Shopify order when the figures are worked out (by the order number the report names, or by the
// payment reference Shopify prints), so it does not matter which file was imported first, and an attempt that never became
// an order is counted like any other.
import { Prisma } from "@/generated/prisma/client";
import type { DateRange } from "@/lib/date-range";
import { db } from "@/lib/db";
import { gapsWithin, type ImportCoverage } from "./coverage";
import { importedSpans } from "./import-spans";
import { eachDay, type Window } from "./period";

export type PaymentCoverage = ImportCoverage;

/** The first and last day a payment was made, in the business's time zone, and the days between that no imported file covered. */
export async function paymentCoverage(businessId: string, timeZone: string): Promise<PaymentCoverage> {
  const [row] = await db.$queryRaw<{ from: string | null; to: string | null }[]>(Prisma.sql`
    SELECT to_char((MIN(transacted_at) AT TIME ZONE 'UTC' AT TIME ZONE ${timeZone})::date, 'YYYY-MM-DD') AS "from",
           to_char((MAX(transacted_at) AT TIME ZONE 'UTC' AT TIME ZONE ${timeZone})::date, 'YYYY-MM-DD') AS "to"
    FROM transactions WHERE business_id = ${businessId}`);
  if (!row?.from || !row.to) return null;
  return { from: row.from, to: row.to, gaps: gapsWithin(await importedSpans(businessId, ["payu"], ["transactions"]), row.from, row.to) };
}

/** Which of the gateway's other reports have been imported at all: the screens that need them say so when they haven't. */
export async function paymentReports(businessId: string): Promise<{ refunds: boolean; settlements: boolean }> {
  const [refunds, settlements] = await Promise.all([db.paymentRefund.count({ where: { businessId } }), db.paymentSettlement.count({ where: { businessId } })]);
  return { refunds: refunds > 0, settlements: settlements > 0 };
}

// The payments of the period, each with whether an order in Shopify's export is the one it paid for. The one place that
// decides what "a payment in the period" means; the queries below start from it.
const PAYMENTS = (businessId: string, w: Window) => Prisma.sql`
  p AS (
    SELECT t.id, t.gateway_transaction_id, t.merchant_txn_id, t.order_ref, t.amount, t.status::text AS status, t.raw_status, t.payment_method, t.bank,
           t.gateway_fee, t.gateway_tax, t.settlement_amount, t.settled_at, t.settlement_ref, t.failure_reason, t.transacted_at,
           (o.id IS NOT NULL) AS matched, o.order_number
    FROM transactions t
    LEFT JOIN LATERAL (
      SELECT o2.id, o2.order_number FROM orders o2
      WHERE o2.business_id = t.business_id
        AND ((t.order_ref IS NOT NULL AND lower(regexp_replace(o2.order_number, '^#+', '')) = lower(t.order_ref))
          OR (o2.payment_reference IS NOT NULL AND (o2.payment_reference = t.merchant_txn_id OR o2.payment_reference = t.gateway_transaction_id)))
      LIMIT 1
    ) o ON true
    WHERE t.business_id = ${businessId} AND t.transacted_at >= ${w.start} AND t.transacted_at < ${w.end}
  )`;

const f = (value: unknown): number => (value === null || value === undefined ? 0 : Number(value));
const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export type PaymentSummary = {
  attempts: number;
  success: number;
  failed: number;
  /** The buyer backed out. */
  cancelled: number;
  pending: number;
  chargeback: number;
  refundedStatus: number;
  /** Money from payments that worked, and the value of the attempts that didn't. */
  successAmount: number;
  failedAmount: number;
  /** What the gateway charged on the successful payments, and the GST on it, over those that came with a fee. */
  fees: number;
  tax: number;
  successWithFee: number;
  /** Successful payments the gateway has paid out, the amount it paid, and the ones it still owes. */
  settledCount: number;
  settledNet: number;
  awaitingCount: number;
  awaitingAmount: number;
  /** Successful payments tied to a Shopify order. */
  matchedSuccess: number;
  chargebackAmount: number;
};

type SummaryRow = Record<keyof PaymentSummary, unknown>;

const SUMMARY = Prisma.sql`
  COUNT(*)::int AS attempts,
  COUNT(*) FILTER (WHERE status = 'success')::int AS success,
  COUNT(*) FILTER (WHERE status = 'failed')::int AS failed,
  COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled,
  COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
  COUNT(*) FILTER (WHERE status = 'chargeback')::int AS chargeback,
  COUNT(*) FILTER (WHERE status = 'refunded')::int AS "refundedStatus",
  COALESCE(SUM(amount) FILTER (WHERE status = 'success'), 0)::float8 AS "successAmount",
  COALESCE(SUM(amount) FILTER (WHERE status IN ('failed', 'cancelled')), 0)::float8 AS "failedAmount",
  COALESCE(SUM(gateway_fee) FILTER (WHERE status = 'success'), 0)::float8 AS fees,
  COALESCE(SUM(gateway_tax) FILTER (WHERE status = 'success'), 0)::float8 AS tax,
  COUNT(*) FILTER (WHERE status = 'success' AND gateway_fee IS NOT NULL)::int AS "successWithFee",
  COUNT(*) FILTER (WHERE status = 'success' AND settled_at IS NOT NULL)::int AS "settledCount",
  COALESCE(SUM(settlement_amount) FILTER (WHERE status = 'success' AND settled_at IS NOT NULL), 0)::float8 AS "settledNet",
  COUNT(*) FILTER (WHERE status = 'success' AND settled_at IS NULL)::int AS "awaitingCount",
  COALESCE(SUM(amount) FILTER (WHERE status = 'success' AND settled_at IS NULL), 0)::float8 AS "awaitingAmount",
  COUNT(*) FILTER (WHERE status = 'success' AND matched)::int AS "matchedSuccess",
  COALESCE(SUM(amount) FILTER (WHERE status = 'chargeback'), 0)::float8 AS "chargebackAmount"`;

function summarize(row: SummaryRow): PaymentSummary {
  return {
    attempts: f(row.attempts),
    success: f(row.success),
    failed: f(row.failed),
    cancelled: f(row.cancelled),
    pending: f(row.pending),
    chargeback: f(row.chargeback),
    refundedStatus: f(row.refundedStatus),
    successAmount: round2(f(row.successAmount)),
    failedAmount: round2(f(row.failedAmount)),
    fees: round2(f(row.fees)),
    tax: round2(f(row.tax)),
    successWithFee: f(row.successWithFee),
    settledCount: f(row.settledCount),
    settledNet: round2(f(row.settledNet)),
    awaitingCount: f(row.awaitingCount),
    awaitingAmount: round2(f(row.awaitingAmount)),
    matchedSuccess: f(row.matchedSuccess),
    chargebackAmount: round2(f(row.chargebackAmount)),
  };
}

export const EMPTY_PAYMENTS: PaymentSummary = summarize({} as SummaryRow);

export async function paymentSummary(businessId: string, w: Window): Promise<PaymentSummary> {
  const [row] = await db.$queryRaw<SummaryRow[]>(Prisma.sql`WITH ${PAYMENTS(businessId, w)} SELECT ${SUMMARY} FROM p`);
  return summarize(row);
}

export type DailyPayments = { day: string; attempts: number; success: number; failed: number; cancelled: number; successAmount: number };

/** One row per calendar day in the range (days with no payments as zeros), so a chart has no gaps. */
export async function paymentsByDay(businessId: string, w: Window, range: DateRange, timeZone: string): Promise<DailyPayments[]> {
  const rows = await db.$queryRaw<{ day: string; attempts: number; success: number; failed: number; cancelled: number; successAmount: number }[]>(Prisma.sql`
    WITH ${PAYMENTS(businessId, w)}
    SELECT to_char((transacted_at AT TIME ZONE 'UTC' AT TIME ZONE ${timeZone})::date, 'YYYY-MM-DD') AS day,
           COUNT(*)::int AS attempts, COUNT(*) FILTER (WHERE status = 'success')::int AS success,
           COUNT(*) FILTER (WHERE status = 'failed')::int AS failed, COUNT(*) FILTER (WHERE status = 'cancelled')::int AS cancelled,
           COALESCE(SUM(amount) FILTER (WHERE status = 'success'), 0)::float8 AS "successAmount"
    FROM p GROUP BY 1 ORDER BY 1`);
  const byDay = new Map(rows.map((row) => [row.day, row]));
  return eachDay(range).map((day) => ({
    day,
    attempts: byDay.get(day)?.attempts ?? 0,
    success: byDay.get(day)?.success ?? 0,
    failed: byDay.get(day)?.failed ?? 0,
    cancelled: byDay.get(day)?.cancelled ?? 0,
    successAmount: round2(f(byDay.get(day)?.successAmount)),
  }));
}

export type PaymentSlice = Pick<PaymentSummary, "attempts" | "success" | "failed" | "cancelled" | "pending" | "successAmount" | "fees" | "tax" | "successWithFee"> & { key: string };

/** The same figures split by payment mode (UPI, cards, net banking...) or by bank; the biggest first. */
export async function paymentsBy(businessId: string, w: Window, dimension: "mode" | "bank", limit = 50): Promise<PaymentSlice[]> {
  const column = dimension === "mode" ? Prisma.sql`payment_method` : Prisma.sql`bank`;
  const rows = await db.$queryRaw<(SummaryRow & { key: string })[]>(Prisma.sql`
    WITH ${PAYMENTS(businessId, w)}
    SELECT COALESCE(NULLIF(TRIM(${column}), ''), 'Not stated') AS key, ${SUMMARY}
    FROM p GROUP BY 1 ORDER BY COUNT(*) DESC, 1 LIMIT ${limit}`);
  return rows.map((row) => {
    const s = summarize(row);
    return { key: row.key, attempts: s.attempts, success: s.success, failed: s.failed, cancelled: s.cancelled, pending: s.pending, successAmount: s.successAmount, fees: s.fees, tax: s.tax, successWithFee: s.successWithFee };
  });
}

export type FailureReason = { reason: string; attempts: number };

/** Why attempts failed, as the gateway says. */
export async function failureReasons(businessId: string, w: Window): Promise<FailureReason[]> {
  return db.$queryRaw<FailureReason[]>(Prisma.sql`
    WITH ${PAYMENTS(businessId, w)}
    SELECT COALESCE(NULLIF(TRIM(failure_reason), ''), 'No reason given') AS reason, COUNT(*)::int AS attempts
    FROM p WHERE status = 'failed' GROUP BY 1 ORDER BY 2 DESC, 1`);
}

export type PaymentRow = {
  gatewayTransactionId: string;
  merchantTxnId: string | null;
  orderRef: string | null;
  orderNumber: string | null;
  at: Date;
  amount: number;
  status: string;
  rawStatus: string | null;
  mode: string | null;
  bank: string | null;
  fee: number | null;
  tax: number | null;
  settledAt: Date | null;
  settlementRef: string | null;
  failureReason: string | null;
  matched: boolean;
};

/** The payments of the period, newest first. */
export async function paymentList(businessId: string, w: Window, options: { limit: number; offset?: number }): Promise<PaymentRow[]> {
  const rows = await db.$queryRaw<
    { gateway_transaction_id: string; merchant_txn_id: string | null; order_ref: string | null; order_number: string | null; transacted_at: Date; amount: unknown; status: string; raw_status: string | null; payment_method: string | null; bank: string | null; gateway_fee: unknown; gateway_tax: unknown; settled_at: Date | null; settlement_ref: string | null; failure_reason: string | null; matched: boolean }[]
  >(Prisma.sql`
    WITH ${PAYMENTS(businessId, w)}
    SELECT gateway_transaction_id, merchant_txn_id, order_ref, order_number, transacted_at, amount, status, raw_status, payment_method, bank, gateway_fee, gateway_tax, settled_at, settlement_ref, failure_reason, matched
    FROM p ORDER BY transacted_at DESC, gateway_transaction_id LIMIT ${options.limit} OFFSET ${options.offset ?? 0}`);
  const orNull = (value: unknown) => (value === null || value === undefined ? null : Number(value));
  return rows.map((row) => ({
    gatewayTransactionId: row.gateway_transaction_id,
    merchantTxnId: row.merchant_txn_id,
    orderRef: row.order_ref,
    orderNumber: row.order_number,
    at: row.transacted_at,
    amount: Number(row.amount),
    status: row.status,
    rawStatus: row.raw_status,
    mode: row.payment_method,
    bank: row.bank,
    fee: orNull(row.gateway_fee),
    tax: orNull(row.gateway_tax),
    settledAt: row.settled_at,
    settlementRef: row.settlement_ref,
    failureReason: row.failure_reason,
    matched: row.matched,
  }));
}

// ── Refunds ────────────────────────────────────────────────────────────────────────────────────

export type RefundSummary = { count: number; amount: number; payments: number };

/** Refunds made in the period (by the day they were refunded). */
export async function gatewayRefundSummary(businessId: string, w: Window): Promise<RefundSummary> {
  const [row] = await db.$queryRaw<{ count: number; amount: number; payments: number }[]>(Prisma.sql`
    SELECT COUNT(*)::int AS count, COALESCE(SUM(amount), 0)::float8 AS amount,
           COUNT(DISTINCT COALESCE(gateway_transaction_id, merchant_txn_id))::int AS payments
    FROM payment_refunds WHERE business_id = ${businessId} AND refunded_at >= ${w.start} AND refunded_at < ${w.end}`);
  return { count: f(row.count), amount: round2(f(row.amount)), payments: f(row.payments) };
}

export type DailyRefunds = { day: string; count: number; amount: number };

export async function refundsByDay(businessId: string, w: Window, range: DateRange, timeZone: string): Promise<DailyRefunds[]> {
  const rows = await db.$queryRaw<{ day: string; count: number; amount: number }[]>(Prisma.sql`
    SELECT to_char((refunded_at AT TIME ZONE 'UTC' AT TIME ZONE ${timeZone})::date, 'YYYY-MM-DD') AS day, COUNT(*)::int AS count, COALESCE(SUM(amount), 0)::float8 AS amount
    FROM payment_refunds WHERE business_id = ${businessId} AND refunded_at >= ${w.start} AND refunded_at < ${w.end} GROUP BY 1 ORDER BY 1`);
  const byDay = new Map(rows.map((row) => [row.day, row]));
  return eachDay(range).map((day) => ({ day, count: byDay.get(day)?.count ?? 0, amount: round2(f(byDay.get(day)?.amount)) }));
}

export type RefundRow = { refundKey: string; gatewayTransactionId: string | null; orderRef: string | null; at: Date; amount: number; status: string | null; reason: string | null };

export async function refundList(businessId: string, w: Window, options: { limit: number; offset?: number }): Promise<RefundRow[]> {
  const rows = await db.paymentRefund.findMany({
    where: { businessId, refundedAt: { gte: w.start, lt: w.end } },
    orderBy: [{ refundedAt: "desc" }, { refundKey: "asc" }],
    take: options.limit,
    skip: options.offset ?? 0,
  });
  return rows.map((row) => ({ refundKey: row.refundKey, gatewayTransactionId: row.gatewayTransactionId, orderRef: row.orderRef, at: row.refundedAt, amount: Number(row.amount), status: row.rawStatus, reason: row.reason }));
}

// ── Settlements ────────────────────────────────────────────────────────────────────────────────

export type SettlementSummary = { count: number; gross: number; fees: number; tax: number; refunds: number; net: number; withBreakdown: number };

/** Payouts made in the period (by the day they were settled). */
export async function settlementSummary(businessId: string, w: Window): Promise<SettlementSummary> {
  const [row] = await db.$queryRaw<{ count: number; gross: number; fees: number; tax: number; refunds: number; net: number; withBreakdown: number }[]>(Prisma.sql`
    SELECT COUNT(*)::int AS count, COALESCE(SUM(gross_amount), 0)::float8 AS gross, COALESCE(SUM(fees), 0)::float8 AS fees, COALESCE(SUM(tax), 0)::float8 AS tax,
           COALESCE(SUM(refunds_adjusted), 0)::float8 AS refunds, COALESCE(SUM(net_amount), 0)::float8 AS net, COUNT(fees)::int AS "withBreakdown"
    FROM payment_settlements WHERE business_id = ${businessId} AND settled_at >= ${w.start} AND settled_at < ${w.end}`);
  return { count: f(row.count), gross: round2(f(row.gross)), fees: round2(f(row.fees)), tax: round2(f(row.tax)), refunds: round2(f(row.refunds)), net: round2(f(row.net)), withBreakdown: f(row.withBreakdown) };
}

export type SettlementRow = { settlementKey: string; settledAt: Date; gross: number | null; fees: number | null; tax: number | null; refunds: number | null; net: number; count: number | null };

export async function settlementList(businessId: string, w: Window, options: { limit: number; offset?: number }): Promise<SettlementRow[]> {
  const rows = await db.paymentSettlement.findMany({
    where: { businessId, settledAt: { gte: w.start, lt: w.end } },
    orderBy: [{ settledAt: "desc" }, { settlementKey: "asc" }],
    take: options.limit,
    skip: options.offset ?? 0,
  });
  const orNull = (value: unknown) => (value === null || value === undefined ? null : Number(value));
  return rows.map((row) => ({ settlementKey: row.settlementKey, settledAt: row.settledAt, gross: orNull(row.grossAmount), fees: orNull(row.fees), tax: orNull(row.tax), refunds: orNull(row.refundsAdjusted), net: Number(row.netAmount), count: row.transactionCount }));
}
