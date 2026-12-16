import { endOfMonth, type DateRange } from "@/lib/date-range";
import { monthlyCostsFor } from "@/lib/costs/monthly";
import { plansFor } from "@/lib/costs/monthly-plan";
import { adsByChannel } from "@/lib/metrics/marketing";
import { buildMonthlyPnl, monthsOfRange, type MonthInput, type PnlRow } from "@/lib/metrics/monthly-pnl";
import { windowOf } from "@/lib/metrics/period";
import { personalizationRevenue, salesSummary } from "@/lib/metrics/sales";
import { periodCoverage } from "@/lib/metrics/kpis";
import { planAgainstActual, type PlanLine } from "@/lib/metrics/plan-vs-actual";
import type { OrderCoverage } from "@/lib/metrics/sales";

/** Prices in an Indian store include 18% GST; ex-GST figures are worked out on that rate (and labelled calculated). */
export const GST_RATE = 0.18;
export const MONTHLY_MAX = 12;

export type MonthlyPnl = { months: string[]; rows: PnlRow[]; billedMonths: string[]; plan: PlanLine[] };

/** One column per calendar month of the range, from the orders, the ad platforms' spend and the bills typed in. */
export async function monthlyPnl(businessId: string, timeZone: string, range: DateRange, orders: OrderCoverage): Promise<MonthlyPnl> {
  const months = monthsOfRange(range.from, range.to, MONTHLY_MAX);
  const [bills, plans] = await Promise.all([monthlyCostsFor(businessId, months.map((month) => `${month}-01`)), plansFor(businessId, months.map((month) => `${month}-01`))]);
  const inputs: MonthInput[] = await Promise.all(
    months.map(async (month) => {
      const whole: DateRange = { from: `${month}-01`, to: endOfMonth(`${month}-01`) };
      const covered = periodCoverage(whole, orders);
      const window = windowOf(whole, timeZone);
      const [sales, personalization, ads] = await Promise.all([covered === "none" ? Promise.resolve(null) : salesSummary(businessId, window), covered === "none" ? Promise.resolve(0) : personalizationRevenue(businessId, window), adsByChannel(businessId, whole)]);
      const stored = bills.get(`${month}-01`);
      return {
        month,
        sales: sales
          ? { netOrders: sales.netOrders, gross: sales.gross, personalization, discounts: sales.discounts, cancellations: sales.cancellations, refunds: sales.refunds, shipping: sales.shipping }
          : null,
        adSpend: { meta: ads.meta.spend > 0 ? ads.meta.spend : null, google: ads.google.spend > 0 ? ads.google.spend : null },
        bills: new Map([...(stored?.entries() ?? [])].map(([key, entry]) => [key, entry.amount])),
      };
    }),
  );
  const rows = buildMonthlyPnl(inputs, { gstRate: GST_RATE });
  return { months, rows, billedMonths: months.filter((month) => bills.has(`${month}-01`)), plan: planAgainstActual(months, plans, rows) };
}

