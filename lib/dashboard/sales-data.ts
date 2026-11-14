import { withCheck } from "@/lib/data-status";
import { periodCoverage, salesTiles, type Coverage, type KpiItem } from "@/lib/metrics/kpis";
import { orderCoverage, salesSummary, type OrderCoverage, type SalesSummary } from "@/lib/metrics/sales";
import { checkFor, periodCheck, type PeriodCheck } from "@/lib/reconciliation/source-check";
import type { MetricsContext } from "./context";

export type SalesData = {
  coverage: OrderCoverage;
  covered: Coverage;
  previousCovered: Coverage;
  current: SalesSummary;
  previous: SalesSummary;
  tiles: Record<string, KpiItem>;
  /** The check against Shopify's own report made for exactly this period, if any. */
  check: PeriodCheck | null;
};

/** The sales summary for the chosen period and for the one to compare with, and the tiles built from them. */
export async function loadSales(ctx: MetricsContext): Promise<SalesData> {
  const businessId = ctx.user.businessId;
  const [coverage, current, previous, check] = await Promise.all([
    orderCoverage(businessId, ctx.timeZone),
    salesSummary(businessId, ctx.current),
    salesSummary(businessId, ctx.previous),
    periodCheck(businessId, ctx.scope.range, ctx.timeZone),
  ]);
  const covered = periodCoverage(ctx.scope.range, coverage);
  const previousCovered = periodCoverage(ctx.scope.compare, coverage);
  const tiles = salesTiles({ current, previous, covered, previousCovered });
  // Only the figure that was compared takes the label, only while the check still holds, and only if it was Actual or Calculated to begin with.
  if (tiles.orders) tiles.orders = { ...tiles.orders, status: withCheck(tiles.orders.status, checkFor(check, "orders")) };
  return { coverage, covered, previousCovered, current, previous, tiles, check };
}
