import { describe, expect, it } from "vitest";
import { addDays, rangeLength } from "@/lib/date-range";
import { expenseInRange, expensesInRange } from "./expenses";

type E = Parameters<typeof expenseInRange>[0];
const monthly = (amount: number, date: string, endDate: string | null = null): E => ({ amount, date, endDate, recurrence: "monthly" });
const once = (amount: number, date: string): E => ({ amount, date, endDate: null, recurrence: "once" });

describe("a one-off expense", () => {
  it("counts in full when its date is in the range, both ends included, and not otherwise", () => {
    expect(expenseInRange(once(30000, "2026-10-12"), { from: "2026-10-01", to: "2026-10-31" })).toBe(30000);
    expect(expenseInRange(once(30000, "2026-10-01"), { from: "2026-10-01", to: "2026-10-01" })).toBe(30000);
    expect(expenseInRange(once(30000, "2026-10-12"), { from: "2026-10-13", to: "2026-10-31" })).toBe(0);
    expect(expenseInRange(once(30000, "2026-10-12"), { from: "2026-09-01", to: "2026-10-11" })).toBe(0);
  });
});

describe("a monthly expense", () => {
  it("costs its whole amount over a whole month it covers", () => {
    for (const [from, to] of [["2026-10-01", "2026-10-31"], ["2026-11-01", "2026-11-30"], ["2026-02-01", "2026-02-28"], ["2028-02-01", "2028-02-29"]]) {
      expect(expenseInRange(monthly(45000, "2025-01-01"), { from, to }), from).toBeCloseTo(45000, 8);
    }
  });

  it("is spread evenly over the days of the month, so part of a month carries its share", () => {
    expect(expenseInRange(monthly(31000, "2026-01-01"), { from: "2026-10-01", to: "2026-10-10" })).toBeCloseTo(10000, 8);
    expect(expenseInRange(monthly(31000, "2026-01-01"), { from: "2026-11-01", to: "2026-11-10" })).toBeCloseTo((31000 * 10) / 30, 8);
    expect(expenseInRange(monthly(28000, "2026-01-01"), { from: "2026-02-15", to: "2026-02-28" })).toBeCloseTo(14000, 8);
  });

  it("adds the months of a range that crosses several", () => {
    const got = expenseInRange(monthly(31000, "2026-01-01"), { from: "2026-10-20", to: "2026-12-10" });
    // 12 days of October (of 31), all 30 of November, 10 days of December (of 31)
    expect(got).toBeCloseTo((31000 * 12) / 31 + 31000 + (31000 * 10) / 31, 6);
  });

  it("starts on its start date, mid-month or not, and takes nothing before it", () => {
    const rent = monthly(30000, "2026-10-16");
    expect(expenseInRange(rent, { from: "2026-10-01", to: "2026-10-31" })).toBeCloseTo((30000 * 16) / 31, 8);
    expect(expenseInRange(rent, { from: "2026-09-01", to: "2026-10-15" })).toBe(0);
    expect(expenseInRange(rent, { from: "2026-11-01", to: "2026-11-30" })).toBeCloseTo(30000, 8);
  });

  it("stops after its end date, which is still a day it applies", () => {
    const lease = monthly(30000, "2026-01-01", "2026-10-10");
    expect(expenseInRange(lease, { from: "2026-10-01", to: "2026-10-31" })).toBeCloseTo((30000 * 10) / 31, 8);
    expect(expenseInRange(lease, { from: "2026-10-11", to: "2026-12-31" })).toBe(0);
    expect(expenseInRange(monthly(30000, "2026-10-05", "2026-10-05"), { from: "2026-10-01", to: "2026-10-31" })).toBeCloseTo(30000 / 31, 8);
  });

  it("is the same however a period is cut up: the parts add up to the whole", () => {
    const rent = monthly(45000, "2026-08-11", "2027-02-20");
    const whole = expenseInRange(rent, { from: "2026-07-01", to: "2027-03-31" });
    let parts = 0;
    for (let from = "2026-07-01"; from <= "2027-03-31"; from = addDays(from, 17)) {
      const to = addDays(from, 16) > "2027-03-31" ? "2027-03-31" : addDays(from, 16);
      parts += expenseInRange(rent, { from, to });
    }
    expect(parts).toBeCloseTo(whole, 6);
    // From 11 Aug to 20 Feb is 6 whole months (Sep-Feb minus the last 8 days) plus part of August, worked out by hand:
    const expected = (45000 * 21) / 31 + 45000 * 5 + (45000 * 20) / 28 + 45000 * 0; // Aug 11-31, Sep-Jan, Feb 1-20
    expect(whole).toBeCloseTo(expected, 4);
  });

  it("costs nothing over an empty or backwards range", () => {
    expect(expenseInRange(monthly(1000, "2026-01-01"), { from: "2026-10-31", to: "2026-10-01" })).toBe(0);
    expect(expenseInRange(once(1000, "2026-10-01"), { from: "2026-10-31", to: "2026-10-01" })).toBe(0);
  });

  it("matches adding up a day's share for every day, worked out the long way", () => {
    const rent = monthly(45000, "2026-09-10", "2026-11-18");
    const range = { from: "2026-09-01", to: "2026-12-31" };
    const days = rangeLength(range);
    let long = 0;
    for (let i = 0; i < days; i += 1) {
      const day = addDays(range.from, i);
      if (day < "2026-09-10" || day > "2026-11-18") continue;
      const [y, m] = day.split("-").map(Number);
      long += 45000 / new Date(Date.UTC(y, m, 0)).getUTCDate();
    }
    expect(expenseInRange(rent, range)).toBeCloseTo(long, 6);
  });
});

describe("all the expenses over a period", () => {
  const expenses = [
    { category: "Rent", amount: 45000, date: "2026-08-01", endDate: null, recurrence: "monthly" as const, isFixed: true },
    { category: " rent ", amount: 5000, date: "2026-08-01", endDate: null, recurrence: "monthly" as const, isFixed: true },
    { category: "Salaries", amount: 120000, date: "2026-08-01", endDate: null, recurrence: "monthly" as const, isFixed: true },
    { category: "Photoshoot", amount: 30000, date: "2026-10-12", endDate: null, recurrence: "once" as const, isFixed: false },
    { category: "Old studio", amount: 9999, date: "2026-01-05", endDate: null, recurrence: "once" as const, isFixed: false },
  ];

  it("adds fixed overheads and everything else separately, to the paisa", () => {
    const october = expensesInRange(expenses, { from: "2026-10-01", to: "2026-10-31" });
    expect(october.fixed).toBe(170000);
    expect(october.other).toBe(30000);
  });

  it("lists each category once (same name in another case is one), fixed first, biggest first, leaving out what cost nothing", () => {
    const october = expensesInRange(expenses, { from: "2026-10-01", to: "2026-10-31" });
    expect(october.lines).toEqual([
      { category: "Salaries", isFixed: true, amount: 120000 },
      { category: "Rent", isFixed: true, amount: 50000 },
      { category: "Photoshoot", isFixed: false, amount: 30000 },
    ]);
  });

  it("shares a partial month, rounded once at the end rather than line by line", () => {
    const week = expensesInRange(expenses, { from: "2026-10-01", to: "2026-10-07" });
    expect(week.fixed).toBe(Math.round(((170000 * 7) / 31) * 100) / 100);
    expect(week.other).toBe(0);
  });

  it("is empty when nothing applies", () => {
    expect(expensesInRange([], { from: "2026-10-01", to: "2026-10-31" })).toEqual({ fixed: 0, other: 0, lines: [] });
    expect(expensesInRange(expenses, { from: "2025-01-01", to: "2025-12-31" })).toEqual({ fixed: 0, other: 0, lines: [] });
  });
});
