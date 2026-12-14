import { describe, expect, it } from "vitest";
import { buildWaterfall } from "./waterfall";
import type { Statement, StatementLine } from "./profit-statement";

const line = (key: string, kind: StatementLine["kind"], amount: number | null): StatementLine => ({ key, label: key, kind, amount, status: "calculated", basis: "" });
const stmt = (lines: StatementLine[]) => ({ lines }) as Statement;

describe("buildWaterfall", () => {
  it("walks revenue kept down through costs to contribution and on to profit", () => {
    const w = buildWaterfall(stmt([line("net_revenue", "revenue", 120), line("rto_revenue", "cost", 20), line("kept_revenue", "subtotal", 100), line("cogs", "cost", 30), line("shipping", "cost", 10), line("contribution", "subtotal", 60), line("fixed_expenses", "expense", 25), line("operating_profit", "subtotal", 35)]));
    expect(w.steps.map((s) => [s.key, s.from, s.to])).toEqual([["kept_revenue", 0, 100], ["cogs", 100, 70], ["shipping", 70, 60], ["contribution", 0, 60], ["fixed_expenses", 60, 35], ["operating_profit", 0, 35]]);
    expect(w.max).toBe(100);
    expect(w.min).toBe(0);
  });

  it("lists a cost with no figure as left out and never draws it as zero", () => {
    const w = buildWaterfall(stmt([line("kept_revenue", "subtotal", 100), line("cogs", "cost", null), line("contribution", "subtotal", 100), line("fixed_expenses", "expense", null), line("operating_profit", "subtotal", null)]));
    expect(w.leftOut).toEqual(["cogs", "fixed_expenses"]);
    expect(w.steps.map((s) => s.key)).toEqual(["kept_revenue", "contribution"]);
  });

  it("goes below zero when costs exceed revenue", () => {
    const w = buildWaterfall(stmt([line("kept_revenue", "subtotal", 10), line("cogs", "cost", 25), line("contribution", "subtotal", -15)]));
    expect(w.min).toBe(-15);
  });
});
