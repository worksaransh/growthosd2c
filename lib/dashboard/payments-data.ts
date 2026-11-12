import { periodCoverage, type Coverage, type KpiItem } from "@/lib/metrics/kpis";
import {
  gatewayRefundSummary, paymentCoverage, paymentReports, paymentSummary, settlementSummary,
  type PaymentCoverage, type PaymentSummary, type RefundSummary, type SettlementSummary,
} from "@/lib/metrics/payments";
import { paymentTiles } from "@/lib/metrics/payments-kpis";
import type { DashboardContext } from "./context";

export type PaymentData = {
  coverage: PaymentCoverage;
  covered: Coverage;
  previousCovered: Coverage;
  current: PaymentSummary;
  previous: PaymentSummary;
  /** Whether the refund and settlement reports have been imported, and what they say for the period and the one to compare with. */
  refunds: { current: RefundSummary; previous: RefundSummary } | null;
  settlements: { current: SettlementSummary; previous: SettlementSummary } | null;
  tiles: Record<string, KpiItem>;
};

/** The payment summary for the chosen period and for the one to compare with, with the refunds and payouts, and the tiles built from them. */
export async function loadPayments(ctx: DashboardContext): Promise<PaymentData> {
  const businessId = ctx.user.businessId;
  const [coverage, current, previous, reports] = await Promise.all([
    paymentCoverage(businessId, ctx.timeZone),
    paymentSummary(businessId, ctx.current),
    paymentSummary(businessId, ctx.previous),
    paymentReports(businessId),
  ]);
  const [refunds, settlements] = await Promise.all([
    reports.refunds ? Promise.all([gatewayRefundSummary(businessId, ctx.current), gatewayRefundSummary(businessId, ctx.previous)]).then(([a, b]) => ({ current: a, previous: b })) : null,
    reports.settlements ? Promise.all([settlementSummary(businessId, ctx.current), settlementSummary(businessId, ctx.previous)]).then(([a, b]) => ({ current: a, previous: b })) : null,
  ]);
  const covered = periodCoverage(ctx.scope.range, coverage);
  const previousCovered = periodCoverage(ctx.scope.compare, coverage);
  return { coverage, covered, previousCovered, current, previous, refunds, settlements, tiles: paymentTiles({ current, previous, covered, previousCovered, refunds, settlements }) };
}
