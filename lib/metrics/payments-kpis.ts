// Turns payment figures into the tiles the Payments screens show: the value, the figure for the comparison period, and how far
// each can be trusted. Three kinds of source sit behind them (the transaction report, the refund report, the settlement report);
// a tile whose report hasn't been imported says so instead of showing a zero that would pass for "none".
import type { DataStatus } from "@/lib/data-status";
import { effectiveFeeRate, gatewayRefundRate, paymentSuccessRate } from "./formulas";
import { comparable, type Coverage, type KpiItem } from "./kpis";
import type { PaymentSummary, RefundSummary, SettlementSummary } from "./payments";

type Base = Omit<KpiItem, "value" | "previous" | "status">;

export type PaymentInputs = {
  current: PaymentSummary;
  previous: PaymentSummary;
  covered: Coverage;
  previousCovered: Coverage;
  /** The refund and settlement reports, when they have been imported at all. */
  refunds: { current: RefundSummary; previous: RefundSummary } | null;
  settlements: { current: SettlementSummary; previous: SettlementSummary } | null;
};

const up = "higher_is_better" as const;
const down = "lower_is_better" as const;
const neutral = "neutral" as const;

const NO_PAYMENTS = "No payments in this period";
const NOT_ENOUGH = "No payment has been settled either way yet";
const NO_FEES = "The imported reports carry no gateway fees";
const NO_REFUND_REPORT = "No refund report imported";
const NO_SETTLEMENT_REPORT = "No settlement report imported";

function tile(base: Base, value: number | null, previous: number | null, inputs: PaymentInputs, exact: DataStatus, whyNull = NOT_ENOUGH): KpiItem {
  if (inputs.covered === "none") return { ...base, value: null, previous: null, status: "missing", reason: NO_PAYMENTS };
  return {
    ...base,
    value,
    previous: comparable(inputs.covered, inputs.previousCovered) ? previous : null,
    status: inputs.covered === "complete" ? exact : "partial",
    reason: value === null ? whyNull : undefined,
  };
}

/** The tiles for the four Payments screens, by key. */
export function paymentTiles(inputs: PaymentInputs): Record<string, KpiItem> {
  const { current: c, previous: p } = inputs;
  const t = (base: Base, value: number | null, previous: number | null, exact: DataStatus, whyNull?: string) => tile(base, value, previous, inputs, exact, whyNull);

  // Fees are only known for the payments whose report carried one.
  const feesKnown = (s: PaymentSummary) => s.successWithFee > 0;
  const feeStatus: DataStatus = c.successWithFee === c.success ? "actual" : "partial";
  const withGst = (s: PaymentSummary) => (feesKnown(s) ? s.fees + s.tax : null);
  const netReceived = (s: PaymentSummary) => (feesKnown(s) ? Math.round((s.successAmount - s.fees - s.tax) * 100) / 100 : null);
  const feeRate = (s: PaymentSummary) => (feesKnown(s) ? effectiveFeeRate(s.fees, s.tax, s.successAmount) : null);
  // "Not yet paid out" only means something when the reports say anything about payouts.
  const knowsPayouts = c.settledCount > 0 || p.settledCount > 0 || inputs.settlements !== null;
  const awaiting = (s: PaymentSummary) => (knowsPayouts ? s.awaitingAmount : null);

  const refunds = inputs.refunds;
  const settlements = inputs.settlements;
  const missing = (base: Base, reason: string): KpiItem => ({ ...base, value: null, previous: null, status: "missing", reason });

  return {
    attempts: t({ key: "attempts", label: "Payment attempts", unit: "integer", polarity: neutral, href: "/payments/transactions" }, c.attempts, p.attempts, "actual"),
    success: t({ key: "success", label: "Successful payments", unit: "integer", polarity: up, href: "/payments/transactions" }, c.success, p.success, "actual"),
    success_rate: t({ key: "success_rate", label: "Payment success rate", unit: "percent", polarity: up, href: "/payments/payment-success" }, paymentSuccessRate(c.success, c.failed, c.cancelled), paymentSuccessRate(p.success, p.failed, p.cancelled), "calculated"),
    failed: t({ key: "failed", label: "Failed attempts", unit: "integer", polarity: down, href: "/payments/payment-success" }, c.failed, p.failed, "actual"),
    abandoned: t({ key: "abandoned", label: "Buyer backed out", unit: "integer", polarity: down, href: "/payments/payment-success" }, c.cancelled, p.cancelled, "actual"),
    pending: t({ key: "pending", label: "Not yet resolved", unit: "integer", polarity: neutral, href: "/payments/transactions" }, c.pending, p.pending, "actual"),
    collected: t({ key: "collected", label: "Collected online", unit: "inr", polarity: up, href: "/payments/transactions" }, c.successAmount, p.successAmount, "actual"),
    lost_value: t({ key: "lost_value", label: "Value of failed and abandoned attempts", unit: "inr", polarity: down, href: "/payments/payment-success" }, c.failedAmount, p.failedAmount, "actual"),
    fees: t({ key: "fees", label: "Gateway fees, with GST", unit: "inr", polarity: down, href: "/payments/gateway-fees" }, withGst(c), withGst(p), feeStatus, NO_FEES),
    fees_ex_gst: t({ key: "fees_ex_gst", label: "Gateway fees, before GST", unit: "inr", polarity: down, href: "/payments/gateway-fees" }, feesKnown(c) ? c.fees : null, feesKnown(p) ? p.fees : null, feeStatus, NO_FEES),
    fee_rate: t({ key: "fee_rate", label: "Effective fee rate", unit: "percent", polarity: down, href: "/payments/gateway-fees" }, feeRate(c), feeRate(p), "calculated", NO_FEES),
    net_received: t({ key: "net_received", label: "Collected, less fees", unit: "inr", polarity: up, href: "/payments/gateway-fees" }, netReceived(c), netReceived(p), "calculated", NO_FEES),
    awaiting: t({ key: "awaiting", label: "Not yet paid out to you", unit: "inr", polarity: neutral, href: "/payments/transactions" }, awaiting(c), awaiting(p), "calculated", "The imported reports carry no settlement dates"),
    chargebacks: t({ key: "chargebacks", label: "Chargebacks", unit: "integer", polarity: down, href: "/payments/refunds" }, c.chargeback, p.chargeback, "actual"),

    refund_amount: refunds
      ? t({ key: "refund_amount", label: "Refunded", unit: "inr", polarity: down, href: "/payments/refunds" }, refunds.current.amount, refunds.previous.amount, "actual")
      : missing({ key: "refund_amount", label: "Refunded", unit: "inr", polarity: down, href: "/payments/refunds" }, NO_REFUND_REPORT),
    refund_count: refunds
      ? t({ key: "refund_count", label: "Refunds made", unit: "integer", polarity: down, href: "/payments/refunds" }, refunds.current.count, refunds.previous.count, "actual")
      : missing({ key: "refund_count", label: "Refunds made", unit: "integer", polarity: down, href: "/payments/refunds" }, NO_REFUND_REPORT),
    refund_rate: refunds
      ? t({ key: "refund_rate", label: "Refunded, as a share of collected", unit: "percent", polarity: down, href: "/payments/refunds" }, gatewayRefundRate(refunds.current.amount, c.successAmount), gatewayRefundRate(refunds.previous.amount, p.successAmount), "calculated", "Nothing was collected in this period")
      : missing({ key: "refund_rate", label: "Refunded, as a share of collected", unit: "percent", polarity: down, href: "/payments/refunds" }, NO_REFUND_REPORT),
    settled_net: settlements
      ? t({ key: "settled_net", label: "Paid out to you", unit: "inr", polarity: neutral, href: "/payments/transactions" }, settlements.current.net, settlements.previous.net, "actual")
      : missing({ key: "settled_net", label: "Paid out to you", unit: "inr", polarity: neutral, href: "/payments/transactions" }, NO_SETTLEMENT_REPORT),
    settled_count: settlements
      ? t({ key: "settled_count", label: "Payouts received", unit: "integer", polarity: neutral, href: "/payments/transactions" }, settlements.current.count, settlements.previous.count, "actual")
      : missing({ key: "settled_count", label: "Payouts received", unit: "integer", polarity: neutral, href: "/payments/transactions" }, NO_SETTLEMENT_REPORT),
  };
}
