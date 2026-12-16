import { expensesInRange } from "@/lib/costs/expenses";
import type { ExpenseRow } from "@/lib/costs/types";
import { addMonths, endOfMonth, startOfMonth, type DateRange } from "@/lib/date-range";
import { periodCoverage } from "@/lib/metrics/kpis";
import { adChannelCoverage, adSplit, adsSummary, type AdCoverage } from "@/lib/metrics/marketing";
import { buildStatement, type Statement } from "@/lib/metrics/profit-statement";
import { EMPTY_PROFIT, profitSummary, type ProfitSummary } from "@/lib/metrics/profitability";
import { windowOf } from "@/lib/metrics/period";
import type { OrderCoverage } from "@/lib/metrics/sales";

export type MonthStatement = {
  /** The calendar month, as "2026-10". */
  month: string;
  /** The days of it inside the chosen range: the whole month unless the range starts or ends inside it. */
  range: DateRange;
  /** The range covers only part of the month. */
  partial: boolean;
  profit: ProfitSummary;
  statement: Statement;
};

/** Months to show at most: a longer range is shown for its latest months, since a statement per month beyond that stops being readable. */
export const MAX_MONTHS = 24;

export type MonthInputs = {
  businessId: string;
  timeZone: string;
  range: DateRange;
  orders: OrderCoverage;
  ads: AdCoverage;
  shipmentsImported: boolean;
  expenses: readonly ExpenseRow[];
};

/** The statement for each calendar month of the range, oldest first. Each is worked out on its own days, so the months add up to the range. */
export async function profitByMonth(inputs: MonthInputs): Promise<MonthStatement[]> {
  const { businessId, timeZone, range, orders, ads, shipmentsImported, expenses } = inputs;
  const months: { month: string; range: DateRange; partial: boolean }[] = [];
  for (let cursor = startOfMonth(range.from); cursor <= range.to; cursor = addMonths(cursor, 1)) {
    const from = cursor < range.from ? range.from : cursor;
    const last = endOfMonth(cursor);
    const to = last > range.to ? range.to : last;
    months.push({ month: cursor.slice(0, 7), range: { from, to }, partial: from !== cursor || to !== last });
  }
  const shown = months.slice(-MAX_MONTHS);
  const channelCoverage = await adChannelCoverage(businessId);
  return Promise.all(
    shown.map(async (entry) => {
      const covered = periodCoverage(entry.range, orders);
      const [profit, spend, split] = await Promise.all([
        covered === "none" ? Promise.resolve(EMPTY_PROFIT) : profitSummary(businessId, windowOf(entry.range, timeZone), timeZone),
        adsSummary(businessId, entry.range),
        adSplit(businessId, entry.range, channelCoverage),
      ]);
      const statement = buildStatement({
        profit,
        ordersCovered: covered,
        shipmentsImported,
        ads: { spend: spend.spend, covered: periodCoverage(entry.range, ads), split },
        expenses: expenses.length === 0 ? null : expensesInRange(expenses, entry.range),
      });
      return { ...entry, profit, statement };
    }),
  );
}
