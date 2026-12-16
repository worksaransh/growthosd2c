import { describe, expect, it } from "vitest";
import { COST_TYPES, COST_TYPE_KEYS, describeAmount } from "./types";
import { checkDate, checkExpenseInput, checkRuleInput, parseAmount, type ExpenseInput, type RuleInput } from "./validate";

const TODAY = "2026-11-13";

const goodRule: RuleInput = { costType: "cogs", scope: "sku", scopeRef: "PEN-GEL-BLU", amountType: "fixed", value: "62", effectiveFrom: "2026-11-01" };
const goodExpense: ExpenseInput = { category: "Rent", amount: "45000", date: "2026-11-01", recurrence: "monthly", isFixed: true };

const bad = (result: { ok: boolean }) => {
  expect(result.ok).toBe(false);
  return (result as { ok: false; error: string }).error;
};

describe("reading an amount", () => {
  it("accepts plain numbers however they are written", () => {
    expect(parseAmount("62")).toBe(62);
    expect(parseAmount(" 1,250.50 ")).toBe(1250.5);
    expect(parseAmount("₹ 2,00,000")).toBe(200000);
    expect(parseAmount(2.5)).toBe(2.5);
    expect(parseAmount("0")).toBe(0);
  });

  it("refuses anything else rather than guessing", () => {
    for (const input of ["", "abc", "12abc", "1e3", "-5", "5-", "1.2.3", null, undefined, {}, NaN, Infinity]) expect(parseAmount(input), String(input)).toBeNull();
  });
});

describe("a date on the cost forms", () => {
  it("accepts a real day from the baseline to a year ahead", () => {
    expect(checkDate("2000-01-01", TODAY, "The date")).toEqual({ ok: true, value: "2000-01-01" });
    expect(checkDate("2027-11-13", TODAY, "The date").ok).toBe(true);
  });

  it("refuses what isn't a date, is too early, or is far ahead", () => {
    expect(bad(checkDate("2026-02-30", TODAY, "The date"))).toMatch(/real date/);
    expect(bad(checkDate("13/11/2026", TODAY, "The date"))).toMatch(/real date/);
    expect(bad(checkDate(undefined, TODAY, "The date"))).toMatch(/real date/);
    expect(bad(checkDate("1999-12-31", TODAY, "The date"))).toMatch(/before/);
    expect(bad(checkDate("2030-01-01", TODAY, "The date"))).toMatch(/year ahead/);
  });
});

describe("a cost rule", () => {
  it("is cleaned: the SKU trimmed, the value rounded to four places", () => {
    const result = checkRuleInput({ ...goodRule, scopeRef: "  PEN-GEL-BLU ", value: "62.123456", note: "  from the Oct invoice " }, TODAY);
    expect(result).toEqual({
      ok: true,
      value: { costType: "cogs", scope: "sku", scopeRef: "PEN-GEL-BLU", amountType: "fixed", value: 62.1235, effectiveFrom: "2026-11-01", note: "from the Oct invoice" },
    });
  });

  it("needs a known cost type, a scope that suits it and, for a SKU or channel, what it is", () => {
    expect(bad(checkRuleInput({ ...goodRule, costType: "bribes" }, TODAY))).toMatch(/which cost/);
    expect(bad(checkRuleInput({ ...goodRule, costType: undefined }, TODAY))).toMatch(/which cost/);
    expect(bad(checkRuleInput({ ...goodRule, scope: "planet" }, TODAY))).toMatch(/applies to/);
    expect(bad(checkRuleInput({ ...goodRule, costType: "packaging" }, TODAY))).toMatch(/can't be set for one SKU/);
    expect(bad(checkRuleInput({ ...goodRule, costType: "cogs", scope: "channel", scopeRef: "web" }, TODAY))).toMatch(/can't be set for one sales channel/);
    expect(bad(checkRuleInput({ ...goodRule, scopeRef: "" }, TODAY))).toMatch(/Enter the SKU/);
    expect(bad(checkRuleInput({ ...goodRule, costType: "packaging", scope: "channel", scopeRef: " " }, TODAY))).toMatch(/sales channel/);
  });

  it("ignores a SKU that was sent along with a store-wide rule", () => {
    const result = checkRuleInput({ ...goodRule, costType: "packaging", scope: "global", scopeRef: "leftover" }, TODAY);
    expect(result).toMatchObject({ ok: true, value: { scope: "global", scopeRef: null } });
  });

  it("limits the amount: not negative, a percentage no more than 100, a rupee amount not absurd", () => {
    expect(bad(checkRuleInput({ ...goodRule, value: "-1" }, TODAY))).toMatch(/number/);
    expect(bad(checkRuleInput({ ...goodRule, value: "abc" }, TODAY))).toMatch(/number/);
    expect(bad(checkRuleInput({ ...goodRule, amountType: "percentage", value: "101" }, TODAY))).toMatch(/more than 100/);
    expect(checkRuleInput({ ...goodRule, amountType: "percentage", value: "100" }, TODAY).ok).toBe(true);
    expect(bad(checkRuleInput({ ...goodRule, value: "99999999999" }, TODAY))).toMatch(/too large/);
    expect(checkRuleInput({ ...goodRule, value: "0" }, TODAY).ok).toBe(true);
    expect(bad(checkRuleInput({ ...goodRule, amountType: "both" }, TODAY))).toMatch(/rupee amount or a percentage/);
  });

  it("checks the date and the note", () => {
    expect(bad(checkRuleInput({ ...goodRule, effectiveFrom: "soon" }, TODAY))).toMatch(/start date/);
    expect(bad(checkRuleInput({ ...goodRule, note: "x".repeat(301) }, TODAY))).toMatch(/300/);
    expect(bad(checkRuleInput({ ...goodRule, note: 5 }, TODAY))).toMatch(/text/);
    expect(checkRuleInput({ ...goodRule, note: "   " }, TODAY)).toMatchObject({ ok: true, value: { note: null } });
  });

  it("refuses names with control characters", () => {
    expect(bad(checkRuleInput({ ...goodRule, scopeRef: "PEN\u0000X" }, TODAY))).toMatch(/can't be saved/);
    expect(bad(checkRuleInput({ ...goodRule, scopeRef: "x".repeat(101) }, TODAY))).toMatch(/too long/);
  });
});

describe("an expense", () => {
  it("is cleaned", () => {
    expect(checkExpenseInput({ ...goodExpense, category: "  Office   rent ", amount: "45,000.456", note: "" }, TODAY)).toEqual({
      ok: true,
      value: { category: "Office rent", amount: 45000.46, date: "2026-11-01", recurrence: "monthly", endDate: null, isFixed: true, note: null },
    });
  });

  it("needs a name, a positive amount, a way of recurring and a fixed-or-not choice", () => {
    expect(bad(checkExpenseInput({ ...goodExpense, category: " " }, TODAY))).toMatch(/what the expense is for/);
    expect(bad(checkExpenseInput({ ...goodExpense, category: "x".repeat(81) }, TODAY))).toMatch(/80/);
    expect(bad(checkExpenseInput({ ...goodExpense, amount: "0" }, TODAY))).toMatch(/more than zero/);
    expect(bad(checkExpenseInput({ ...goodExpense, amount: "free" }, TODAY))).toMatch(/number/);
    expect(bad(checkExpenseInput({ ...goodExpense, amount: "0.001" }, TODAY))).toMatch(/paisa/);
    expect(bad(checkExpenseInput({ ...goodExpense, amount: "99999999999" }, TODAY))).toMatch(/too large/);
    expect(bad(checkExpenseInput({ ...goodExpense, recurrence: "weekly" }, TODAY))).toMatch(/one-off or monthly/);
    expect(bad(checkExpenseInput({ ...goodExpense, isFixed: "yes" }, TODAY))).toMatch(/fixed overhead/);
  });

  it("takes an end date only for a monthly expense, and not before it starts", () => {
    expect(checkExpenseInput({ ...goodExpense, endDate: "2027-03-31" }, TODAY)).toMatchObject({ ok: true, value: { endDate: "2027-03-31" } });
    expect(bad(checkExpenseInput({ ...goodExpense, endDate: "2026-10-31" }, TODAY))).toMatch(/before the start/);
    expect(bad(checkExpenseInput({ ...goodExpense, endDate: "later" }, TODAY))).toMatch(/end date/);
    expect(checkExpenseInput({ ...goodExpense, recurrence: "once", endDate: "2027-03-31" }, TODAY)).toMatchObject({ ok: true, value: { endDate: null } });
    expect(checkExpenseInput({ ...goodExpense, endDate: "" }, TODAY)).toMatchObject({ ok: true, value: { endDate: null } });
  });
});

describe("the cost types", () => {
  it("have unique keys, wording for both ways of entering them and a home scope", () => {
    expect(new Set(COST_TYPE_KEYS).size).toBe(COST_TYPES.length);
    for (const type of COST_TYPES) {
      expect(type.label.length).toBeGreaterThan(0);
      expect(type.short.length).toBeGreaterThan(0);
      expect(type.fixedLabel).toMatch(/₹/);
      expect(type.percentLabel).toMatch(/%/);
      expect(type.help.length).toBeGreaterThan(20);
      expect(type.scopes.length).toBeGreaterThan(0);
    }
  });

  it("only let a SKU have its own cost for COGS", () => {
    expect(COST_TYPES.filter((type) => type.scopes.includes("sku")).map((type) => type.key)).toEqual(["cogs"]);
  });

  it("describes an amount in a few words", () => {
    expect(describeAmount({ costType: "cogs", amountType: "fixed", value: 62 })).toBe("₹62 per unit");
    expect(describeAmount({ costType: "packaging", amountType: "fixed", value: 12.5 })).toBe("₹12.5 per order");
    expect(describeAmount({ costType: "payment_fee", amountType: "percentage", value: 2.0 })).toBe("2%");
    expect(describeAmount({ costType: "payment_fee", amountType: "percentage", value: 1.8 })).toBe("1.8%");
  });
});
