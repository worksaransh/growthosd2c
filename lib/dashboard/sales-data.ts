import { periodCoverage, salesTiles, type Coverage, type KpiItem } from "@/lib/metrics/kpis";
import { orderCoverage, salesSummary, type OrderCoverage, type SalesSummary } from "@/lib/metrics/sales";
import type { DashboardContext } from "./context";

export type SalesData = {
  coverage: OrderCoverage;
  covered: Coverage;
  previousCovered: Coverage;
  current: SalesSummary;
  previous: SalesSummary;
  tiles: Record<string, KpiItem>;
};

/** The sales summary for the chosen period and for the one to compare with, and the tiles built from them. */
export async function loadSales(ctx: DashboardContext): Promise<SalesData> {
  const businessId = ctx.user.businessId;
  const [coverage, current, previous] = await Promise.all([
    orderCoverage(businessId, ctx.timeZone),
    salesSummary(businessId, ctx.current),
    salesSummary(businessId, ctx.previous),
  ]);
  const covered = periodCoverage(ctx.scope.range, coverage);
  const previousCovered = periodCoverage(ctx.scope.compare, coverage);
  return { coverage, covered, previousCovered, current, previous, tiles: salesTiles({ current, previous, covered, previousCovered }) };
}
