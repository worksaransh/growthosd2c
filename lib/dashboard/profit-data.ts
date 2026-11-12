import { expensesInRange } from "@/lib/costs/expenses";
import { listExpenses } from "@/lib/costs/queries";
import type { ExpenseRow } from "@/lib/costs/types";
import { adCoverage, adsSummary, type AdCoverage } from "@/lib/metrics/marketing";
import { periodCoverage, type Coverage, type KpiItem } from "@/lib/metrics/kpis";
import { shipmentCoverage, type ShipmentCoverage } from "@/lib/metrics/operations";
import { buildStatement, type Statement } from "@/lib/metrics/profit-statement";
import { profitTiles } from "@/lib/metrics/profit-kpis";
import { EMPTY_PROFIT, profitSummary, type ProfitSummary } from "@/lib/metrics/profitability";
import { orderCoverage, type OrderCoverage } from "@/lib/metrics/sales";
import type { DashboardContext } from "./context";

export type ProfitData = {
  orderCoverage: OrderCoverage;
  adCoverage: AdCoverage;
  shipmentCoverage: ShipmentCoverage;
  ordersCovered: Coverage;
  previousOrdersCovered: Coverage;
  /** Whether any shipments report has been imported at all. */
  shipmentsImported: boolean;
  hasOrders: boolean;
  profit: { current: ProfitSummary; previous: ProfitSummary };
  statement: { current: Statement; previous: Statement };
  expenses: ExpenseRow[];
  tiles: Record<string, KpiItem>;
};

/**
 * What every profitability screen starts from: the orders of the chosen period and of the one to compare with, each given its
 * costs, the ad spend and expenses for the same days, the statement built from them (what each line is and how far to trust it)
 * and the tiles. Nothing is worked out for a period no imported orders cover: the statement says so.
 */
export async function loadProfit(ctx: DashboardContext): Promise<ProfitData> {
  const businessId = ctx.user.businessId;
  const [orders, ads, shipments, expenses] = await Promise.all([orderCoverage(businessId, ctx.timeZone), adCoverage(businessId), shipmentCoverage(businessId, ctx.timeZone), listExpenses(businessId)]);

  const ordersCovered = periodCoverage(ctx.scope.range, orders);
  const previousOrdersCovered = periodCoverage(ctx.scope.compare, orders);
  const [current, previous, spendNow, spendBefore] = await Promise.all([
    ordersCovered === "none" ? EMPTY_PROFIT : profitSummary(businessId, ctx.current, ctx.timeZone),
    previousOrdersCovered === "none" ? EMPTY_PROFIT : profitSummary(businessId, ctx.previous, ctx.timeZone),
    adsSummary(businessId, ctx.scope.range),
    adsSummary(businessId, ctx.scope.compare),
  ]);

  const shipmentsImported = shipments !== null;
  const statementFor = (profit: ProfitSummary, covered: Coverage, spend: number, range: typeof ctx.scope.range): Statement =>
    buildStatement({
      profit,
      ordersCovered: covered,
      shipmentsImported,
      ads: { spend, covered: periodCoverage(range, ads) },
      expenses: expenses.length === 0 ? null : expensesInRange(expenses, range),
    });
  const now = statementFor(current, ordersCovered, spendNow.spend, ctx.scope.range);
  const before = statementFor(previous, previousOrdersCovered, spendBefore.spend, ctx.scope.compare);

  return {
    orderCoverage: orders,
    adCoverage: ads,
    shipmentCoverage: shipments,
    ordersCovered,
    previousOrdersCovered,
    shipmentsImported,
    hasOrders: orders !== null,
    profit: { current, previous },
    statement: { current: now, previous: before },
    expenses,
    tiles: profitTiles({ current: now, previous: before, noOrders: ordersCovered === "none" }),
  };
}
