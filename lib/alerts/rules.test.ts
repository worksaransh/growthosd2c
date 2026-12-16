import { describe, expect, it } from "vitest";
import { isPermissionKey } from "@/lib/access/permissions";
import { findModule } from "@/lib/nav";
import { RULES, alertMessage, amountText, checkThreshold, compared, figureText, isCrossed, isRuleKey, ruleByKey, shownPrecision, thresholdText, type RuleKey } from "./rules";

const rule = (key: RuleKey) => ruleByKey(key)!;

describe("the catalog of alerts", () => {
  it("has one rule per key, each pointing at a screen that exists and a permission that exists", () => {
    expect(new Set(RULES.map((entry) => entry.key)).size).toBe(RULES.length);
    for (const entry of RULES) {
      expect(findModule(entry.href), `${entry.key} -> ${entry.href}`).toBeDefined();
      const access = typeof entry.access === "string" ? [entry.access] : entry.access.anyOf;
      for (const key of access) expect(isPermissionKey(key), `${entry.key} needs ${key}`).toBe(true);
      expect(entry.min).toBeLessThan(entry.max);
      expect(entry.example).toMatch(/^\d+(\.\d+)?$/);
      // The example is one the rule would accept.
      expect(checkThreshold(entry, entry.example).ok, entry.key).toBe(true);
    }
  });

  it("knows its keys", () => {
    expect(isRuleKey("mer_min")).toBe(true);
    expect(isRuleKey("mer")).toBe(false);
    expect(isRuleKey(undefined)).toBe(false);
    expect(ruleByKey("cac_max")?.subject).toBe("CAC");
  });

  it("asks for each figure on the dashboard that shows it", () => {
    expect(rule("net_revenue_fall_pct").access).toBe("view.revenue");
    expect(rule("rto_rate_max_pct").access).toBe("view.operations");
    expect(rule("payment_success_min_pct").access).toBe("view.payments");
    expect(rule("contribution_margin_min_pct").access).toBe("view.profitability");
    expect(rule("mer_min").access).toBe("view.marketing");
  });
});

describe("what a threshold may be", () => {
  it("takes a number inside the range, with commas and spaces tolerated, kept to two decimals", () => {
    expect(checkThreshold(rule("payment_success_min_pct"), "90")).toEqual({ ok: true, value: 90 });
    expect(checkThreshold(rule("payment_success_min_pct"), " 87.5 ")).toEqual({ ok: true, value: 87.5 });
    expect(checkThreshold(rule("payment_success_min_pct"), 92)).toEqual({ ok: true, value: 92 });
    expect(checkThreshold(rule("cac_max"), "1,250")).toEqual({ ok: true, value: 1250 });
    expect(checkThreshold(rule("mer_min"), "2.345")).toEqual({ ok: true, value: 2.35 });
    expect(checkThreshold(rule("contribution_margin_min_pct"), "0")).toEqual({ ok: true, value: 0 });
  });

  it("refuses what isn't a number, is out of range, or isn't whole where it must be", () => {
    const refused = (key: RuleKey, raw: unknown) => {
      const result = checkThreshold(rule(key), raw);
      expect(result.ok, `${key} ${String(raw)}`).toBe(false);
      return (result as { ok: false; error: string }).error;
    };
    for (const raw of ["", "  ", "abc", "12abc", "1e3", "NaN", "Infinity", "--5", null, undefined, {}, []]) refused("rto_rate_max_pct", raw);
    refused("payment_success_min_pct", "0");
    refused("payment_success_min_pct", "100.5");
    refused("rto_rate_max_pct", "-1");
    refused("contribution_margin_min_pct", "-0.1");
    expect(refused("data_age_max_days", "7.5")).toBe('Enter a whole number from 1 to 365 for "A source\'s latest file is more than this many days old".');
    expect(refused("payment_success_min_pct", "150")).toBe('Enter a number from 1% to 100% for "Payment success rate falls below".');
  });
});

describe("whether a figure has crossed its threshold", () => {
  it("reads a rate as a percent, and a change as a percent of the earlier figure", () => {
    expect(compared(rule("rto_rate_max_pct"), { value: 0.184, previous: null })).toBeCloseTo(18.4, 10);
    expect(compared(rule("mer_min"), { value: 1.8, previous: null })).toBe(1.8);
    expect(compared(rule("cac_max"), { value: 980, previous: 700 })).toBe(980);
    expect(compared(rule("data_age_max_days"), { value: 7, previous: null })).toBe(7);
    expect(compared(rule("net_revenue_fall_pct"), { value: 75, previous: 100 })).toBe(25);
    expect(compared(rule("net_revenue_fall_pct"), { value: 130, previous: 100 })).toBe(-30);
    expect(compared(rule("ad_spend_rise_pct"), { value: 150, previous: 100 })).toBe(50);
  });

  it("says nothing when there is nothing to compare, rather than inventing a percentage", () => {
    expect(compared(rule("net_revenue_fall_pct"), { value: 75, previous: null })).toBeNull();
    expect(compared(rule("net_revenue_fall_pct"), { value: 75, previous: 0 })).toBeNull();
    expect(compared(rule("ad_spend_rise_pct"), { value: 10, previous: 0 })).toBeNull();
    expect(compared(rule("rto_rate_max_pct"), { value: null, previous: 0.1 })).toBeNull();
    expect(compared(rule("rto_rate_max_pct"), { value: Number.NaN, previous: 0.1 })).toBeNull();
  });

  it("crosses under a minimum and over every other kind of limit, never on the line itself", () => {
    const success = rule("payment_success_min_pct");
    expect(isCrossed(success, 89.9, 90)).toBe(true);
    expect(isCrossed(success, 90, 90)).toBe(false);
    expect(isCrossed(success, 95, 90)).toBe(false);
    const rto = rule("rto_rate_max_pct");
    expect(isCrossed(rto, 15.1, 15)).toBe(true);
    expect(isCrossed(rto, 15, 15)).toBe(false);
    const fall = rule("net_revenue_fall_pct");
    expect(isCrossed(fall, 25.1, 25)).toBe(true);
    expect(isCrossed(fall, 25, 25)).toBe(false);
    expect(isCrossed(fall, -40, 25)).toBe(false);
    expect(isCrossed(rule("data_age_max_days"), 8, 7)).toBe(true);
    expect(isCrossed(rule("data_age_max_days"), 7, 7)).toBe(false);
  });

  it("judges the figure as it is shown, so the wording and the decision agree", () => {
    const success = rule("payment_success_min_pct");
    // 89.96 is shown as 90.0%, which is not below 90%.
    expect(shownPrecision(success, 89.96)).toBe(90);
    expect(isCrossed(success, 89.96, 90)).toBe(false);
    expect(isCrossed(success, 89.94, 90)).toBe(true);
    expect(shownPrecision(rule("mer_min"), 2.499)).toBe(2.5);
    expect(isCrossed(rule("mer_min"), 2.499, 2.5)).toBe(false);
    expect(shownPrecision(rule("cac_max"), 850.4)).toBe(850);
    expect(isCrossed(rule("cac_max"), 850.4, 850)).toBe(false);
    expect(isCrossed(rule("cac_max"), 850.6, 850)).toBe(true);
  });
});

describe("the wording", () => {
  const week = { from: "2026-10-25", to: "2026-10-31" };
  const before = { from: "2026-10-18", to: "2026-10-24" };

  it("writes thresholds and figures as they read on screen", () => {
    expect(amountText(rule("payment_success_min_pct"), 90)).toBe("90%");
    expect(amountText(rule("gateway_fee_rate_max_pct"), 2.5)).toBe("2.5%");
    expect(amountText(rule("mer_min"), 2.5)).toBe("2.50x");
    expect(amountText(rule("cac_max"), 1250)).toBe("₹1,250");
    expect(amountText(rule("data_age_max_days"), 1)).toBe("1 day");
    expect(amountText(rule("data_age_max_days"), 7)).toBe("7 days");
    expect(thresholdText(rule("net_revenue_fall_pct"), 25)).toBe("a fall of more than 25%");
    expect(thresholdText(rule("ad_spend_rise_pct"), 30)).toBe("a rise of more than 30%");
    expect(thresholdText(rule("payment_success_min_pct"), 90)).toBe("below 90%");
    expect(thresholdText(rule("rto_rate_max_pct"), 15)).toBe("above 15%");
    expect(thresholdText(rule("data_age_max_days"), 5)).toBe("more than 5 days");
    expect(figureText(rule("rto_rate_max_pct"), 0.1842)).toBe("18.4%");
    expect(figureText(rule("net_revenue_fall_pct"), 325000)).toBe("₹3,25,000");
    expect(figureText(rule("mer_min"), 1.8)).toBe("1.80x");
  });

  it("states a fall, with both periods and the threshold, and no cause", () => {
    const def = rule("net_revenue_fall_pct");
    expect(alertMessage(def, { threshold: 25, figure: 36.4, value: 325000, previous: 511000, window: week, compare: before })).toBe(
      "Net revenue for 25–31 Oct 2026 was ₹3,25,000, 36.4% lower than the 7 days before (18–24 Oct 2026: ₹5,11,000). Your threshold is a fall of more than 25%.",
    );
  });

  it("states a rise in spend", () => {
    expect(alertMessage(rule("ad_spend_rise_pct"), { threshold: 30, figure: 45, value: 145000, previous: 100000, window: week, compare: before })).toBe(
      "Ad spend for 25–31 Oct 2026 was ₹1,45,000, 45.0% higher than the 7 days before (18–24 Oct 2026: ₹1,00,000). Your threshold is a rise of more than 30%.",
    );
  });

  it("states a rate or a ratio against its threshold", () => {
    expect(alertMessage(rule("payment_success_min_pct"), { threshold: 90, figure: 87.2, value: 0.872, previous: null, window: week, compare: null })).toBe(
      "Payment success rate for 25–31 Oct 2026 was 87.2%, below your threshold of 90%.",
    );
    expect(alertMessage(rule("rto_rate_max_pct"), { threshold: 15, figure: 18.4, value: 0.184, previous: null, window: { from: "2026-10-02", to: "2026-10-31" }, compare: null })).toBe(
      "RTO rate for 2–31 Oct 2026 was 18.4%, above your threshold of 15%.",
    );
    expect(alertMessage(rule("mer_min"), { threshold: 2.5, figure: 1.8, value: 1.8, previous: null, window: week, compare: null })).toBe("MER for 25–31 Oct 2026 was 1.80x, below your threshold of 2.50x.");
    expect(alertMessage(rule("cac_max"), { threshold: 850, figure: 980, value: 980, previous: null, window: week, compare: null })).toBe("CAC for 25–31 Oct 2026 was ₹980, above your threshold of ₹850.");
  });

  it("names the SKUs behind a lowest or highest stock cover, the most extreme first, and only those that cross the threshold", () => {
    const window = { from: "2026-10-02", to: "2026-10-31" };
    const low = [{ label: "PEN-1", value: 3 }, { label: "NB-2", value: 6 }, { label: "X-3", value: 20 }];
    expect(alertMessage(rule("low_stock_days_min"), { threshold: 14, figure: 3, value: 3, previous: null, window, compare: null, items: low })).toBe(
      "Lowest stock cover for 2–31 Oct 2026 was 3 days, below your threshold of 14 days. PEN-1 (3 days) and 1 other SKU are below it.",
    );
    expect(alertMessage(rule("low_stock_days_min"), { threshold: 5, figure: 3, value: 3, previous: null, window, compare: null, items: low })).toBe(
      "Lowest stock cover for 2–31 Oct 2026 was 3 days, below your threshold of 5 days. PEN-1 (3 days) is below it.",
    );
    const high = [{ label: "NT-STK-6", value: 260 }, { label: "DSK-1", value: 150 }, { label: "FLD-5", value: 100 }];
    expect(alertMessage(rule("overstock_days_max"), { threshold: 120, figure: 260, value: 260, previous: null, window, compare: null, items: high })).toBe(
      "Most stock cover for 2–31 Oct 2026 was 260 days, above your threshold of 120 days. NT-STK-6 (260 days) and 1 other SKU are above it.",
    );
    // No items given: the plain sentence.
    expect(alertMessage(rule("low_stock_days_min"), { threshold: 14, figure: 3, value: 3, previous: null, window, compare: null })).toBe("Lowest stock cover for 2–31 Oct 2026 was 3 days, below your threshold of 14 days.");
  });

  it("states how old a source's latest file is", () => {
    expect(alertMessage(rule("data_age_max_days"), { threshold: 5, figure: 12, value: 12, previous: null, window: { from: "2026-08-03", to: "2026-10-31" }, compare: null, entityLabel: "Shopify orders" })).toBe(
      "Shopify orders: the latest day imported is 31 Oct 2026, 12 days ago. Your threshold is more than 5 days.",
    );
  });
});
