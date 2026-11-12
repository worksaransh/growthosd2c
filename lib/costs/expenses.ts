// What an expense costs over a stretch of days. A one-off counts in full on its date. A monthly expense is spread evenly over the
// days of each month it covers (so ₹31,000 a month is ₹1,000 a day in a 31-day month and ₹1,033.33 in a 30-day one), which makes
// a half-month carry half the rent and a month that is only partly covered carry only its share. Pure, so the P&L, its export and
// its tests all use the same arithmetic.
import { addMonths, daysBetween, endOfMonth, startOfMonth, type DateRange } from "@/lib/date-range";
import type { ExpenseRow } from "./types";

const daysInMonthOf = (iso: string): number => daysBetween(startOfMonth(iso), endOfMonth(iso)) + 1;

const later = (a: string, b: string): string => (a > b ? a : b);
const earlier = (a: string, b: string): string => (a < b ? a : b);

/** The amount an expense costs for the days of `range` (both ends included), not yet rounded: round once, after adding up. */
export function expenseInRange(expense: Pick<ExpenseRow, "amount" | "date" | "endDate" | "recurrence">, range: DateRange): number {
  if (range.to < range.from) return 0;
  if (expense.recurrence === "once") return expense.date >= range.from && expense.date <= range.to ? expense.amount : 0;

  const first = later(range.from, expense.date);
  const last = expense.endDate === null ? range.to : earlier(range.to, expense.endDate);
  if (last < first) return 0;

  let total = 0;
  for (let month = startOfMonth(first); month <= last; month = addMonths(month, 1)) {
    const from = later(month, first);
    const to = earlier(endOfMonth(month), last);
    total += (expense.amount * (daysBetween(from, to) + 1)) / daysInMonthOf(month);
  }
  return total;
}

export type ExpenseLine = { category: string; isFixed: boolean; amount: number };

export type ExpenseTotals = {
  /** Fixed overheads in the period, to the paisa. */
  fixed: number;
  /** Everything else entered as an expense, to the paisa. */
  other: number;
  /** Each category in the period (fixed ones and the rest listed apart), biggest first, to the paisa; categories that cost nothing in the period are left out. */
  lines: ExpenseLine[];
};

const paise = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;

/** Every expense over the days of `range`, added up by kind and by category. */
export function expensesInRange(expenses: readonly Pick<ExpenseRow, "category" | "amount" | "date" | "endDate" | "recurrence" | "isFixed">[], range: DateRange): ExpenseTotals {
  const byLine = new Map<string, ExpenseLine>();
  for (const expense of expenses) {
    const amount = expenseInRange(expense, range);
    if (amount === 0) continue;
    const key = `${expense.isFixed ? "fixed" : "other"}|${expense.category.trim().toLowerCase()}`;
    const line = byLine.get(key) ?? { category: expense.category.trim(), isFixed: expense.isFixed, amount: 0 };
    line.amount += amount;
    byLine.set(key, line);
  }
  const lines = [...byLine.values()].map((line) => ({ ...line, amount: paise(line.amount) })).filter((line) => line.amount > 0);
  lines.sort((a, b) => Number(b.isFixed) - Number(a.isFixed) || b.amount - a.amount || a.category.localeCompare(b.category));
  return {
    fixed: paise([...byLine.values()].filter((line) => line.isFixed).reduce((sum, line) => sum + line.amount, 0)),
    other: paise([...byLine.values()].filter((line) => !line.isFixed).reduce((sum, line) => sum + line.amount, 0)),
    lines,
  };
}
