import { describe, expect, it } from "vitest";
import { cleanPlan } from "@/lib/costs/monthly-plan";
import { buildMonthlyPnl, type MonthInput } from "./monthly-pnl";
import { planAgainstActual } from "./plan-vs-actual";

const sales = { netOrders: 378, gross: 326_405, personalization: 0, discounts: 6_964, cancellations: 0, refunds: 8_617, shipping: 28_677 };
const month = (bills: [string, number][]): MonthInput => ({ month: "2026-09", sales, adSpend: { meta: null, google: null }, bills: new Map(bills) });

describe("plan against actual", () => {
  const plans = new Map([["2026-09-01", { orders: 3602, aov: 1050, marketingPercent: 40 }]]);

  it("shows nothing when no month has a plan", () => {
    const rows = buildMonthlyPnl([month([])], { gstRate: 0.18 });
    expect(planAgainstActual(["2026-09"], new Map(), rows)).toEqual([]);
  });

  it("compares planned orders and planned gross order value with the real ones, as actual minus plan", () => {
    const rows = buildMonthlyPnl([month([])], { gstRate: 0.18 });
    const lines = planAgainstActual(["2026-09"], plans, rows);
    expect(lines[0].months[0]).toEqual({ plan: 3602, actual: 378, difference: -3224, percent: -89.51 });
    expect(lines[1].months[0].plan).toBe(3_782_100);
    expect(lines[1].months[0].actual).toBe(276_614.41);
    expect(lines.map((line) => line.key)).toEqual(["orders", "gross", "marketing"]);
  });

  it("compares marketing as a share of revenue only when the month's marketing costs are known", () => {
    const without = planAgainstActual(["2026-09"], plans, buildMonthlyPnl([month([])], { gstRate: 0.18 }));
    expect(without[2].months[0]).toEqual({ plan: 40, actual: null, difference: null, percent: null });
    const withBill = planAgainstActual(["2026-09"], plans, buildMonthlyPnl([month([["meta_ads", 181_056.23]])], { gstRate: 0.18 }));
    expect(withBill[2].months[0].plan).toBe(40);
    expect(withBill[2].months[0].actual).toBe(62.93);
    expect(withBill[2].months[0].difference).toBe(22.93);
  });

  it("leaves a month with no plan out of the comparison", () => {
    const lines = planAgainstActual(["2026-08", "2026-09"], plans, buildMonthlyPnl([{ ...month([]), month: "2026-08" }, month([])], { gstRate: 0.18 }));
    expect(lines[0].months[0]).toEqual({ plan: null, actual: 378, difference: null, percent: null });
  });
});

describe("a month's plan as typed", () => {
  it("needs orders and average order value together", () => {
    expect(() => cleanPlan({ month: "2026-09", orders: "100" })).toThrow(/both/);
    expect(cleanPlan({ month: "2026-09", orders: "", aov: "" })).toBeNull();
  });
  it("accepts commas, rupee signs and a percent sign, and keeps whole orders", () => {
    expect(cleanPlan({ month: "2026-09", orders: "3,602", aov: "₹1,050", marketingPercent: "40%" })).toEqual({ month: "2026-09-01", orders: 3602, aov: 1050, marketingPercent: 40 });
    expect(() => cleanPlan({ month: "2026-09", orders: "10.5", aov: "100" })).toThrow(/whole/);
  });
});
