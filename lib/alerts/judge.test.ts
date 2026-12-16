import { describe, expect, it } from "vitest";
import { judge } from "./evaluate";
import type { Measured } from "./measure";
import { ruleByKey, type RuleKey } from "./rules";

const rule = (key: RuleKey) => ruleByKey(key)!;
const week = { from: "2026-10-25", to: "2026-10-31" };
const before = { from: "2026-10-18", to: "2026-10-24" };

const measured = (over: Partial<Measured> = {}): Measured => ({ entity: null, value: 0.872, previous: null, status: "calculated", reason: null, window: week, compare: null, ...over });

describe("judging one alert for one thing", () => {
  it("does nothing while there is no threshold", () => {
    expect(judge(rule("payment_success_min_pct"), null, measured())).toMatchObject({ state: "off", message: null, figure: null });
  });

  it("raises an alert, worded from the figures, when the threshold is crossed", () => {
    const result = judge(rule("payment_success_min_pct"), 90, measured());
    expect(result.state).toBe("crossed");
    expect(result.figure).toBeCloseTo(87.2, 10);
    expect(result.message).toBe("Payment success rate for 25–31 Oct 2026 was 87.2%, below your threshold of 90%.");
    expect(result.note).toBeNull();
  });

  it("says the figure is back inside the threshold when it is", () => {
    const result = judge(rule("payment_success_min_pct"), 80, measured());
    expect(result.state).toBe("ok");
    expect(result.message).toBeNull();
    expect(result.note).toBe("Payment success rate for 25–31 Oct 2026 was 87.2%, back within your threshold.");
  });

  it("is not checked on a figure its own screen calls partial or missing, however far over it looks", () => {
    expect(judge(rule("payment_success_min_pct"), 99, measured({ status: "partial", reason: "No data is imported for 28–31 Oct 2026." }))).toMatchObject({ state: "unchecked", message: null, note: "No data is imported for 28–31 Oct 2026." });
    expect(judge(rule("payment_success_min_pct"), 99, measured({ status: "missing", value: null, reason: "No PayU payments have been imported yet." }))).toMatchObject({ state: "unchecked", note: "No PayU payments have been imported yet." });
    // An estimate is still the best figure there is, and is checked.
    expect(judge(rule("contribution_margin_min_pct"), 20, measured({ status: "estimated", value: 0.05 })).state).toBe("crossed");
  });

  it("is not checked when there is nothing to compare a fall with, and says what is missing", () => {
    const result = judge(rule("net_revenue_fall_pct"), 25, measured({ value: 300000, previous: null, compare: before }));
    expect(result.state).toBe("unchecked");
    expect(result.note).toBe("There is nothing to compare with: 18–24 Oct 2026 isn't fully imported, or had none.");
  });

  it("raises a fall alert only when both periods are there", () => {
    const result = judge(rule("net_revenue_fall_pct"), 25, measured({ value: 325000, previous: 511000, compare: before }));
    expect(result.state).toBe("crossed");
    expect(result.message).toBe("Net revenue for 25–31 Oct 2026 was ₹3,25,000, 36.4% lower than the 7 days before (18–24 Oct 2026: ₹5,11,000). Your threshold is a fall of more than 25%.");
    expect(judge(rule("net_revenue_fall_pct"), 25, measured({ value: 450000, previous: 511000, compare: before })).state).toBe("ok");
    // A rise is not a fall.
    expect(judge(rule("net_revenue_fall_pct"), 25, measured({ value: 600000, previous: 511000, compare: before })).state).toBe("ok");
  });

  it("raises a data-age alert for a source whose latest day is too old, and closes it for one with nothing imported", () => {
    const entity = { ref: "source:orders", label: "Shopify orders" };
    const old = measured({ entity, value: 12, window: { from: "2026-08-03", to: "2026-10-31" }, status: "actual" });
    expect(judge(rule("data_age_max_days"), 5, old).message).toBe("Shopify orders: the latest day imported is 31 Oct 2026, 12 days ago. Your threshold is more than 5 days.");
    expect(judge(rule("data_age_max_days"), 12, old).state).toBe("ok");
    expect(judge(rule("data_age_max_days"), 5, measured({ entity, value: null, status: "missing", reason: "Nothing from Shopify orders is imported.", window: null }))).toMatchObject({ state: "ok", note: "Nothing from Shopify orders is imported." });
  });

  it("never crosses on the line itself", () => {
    expect(judge(rule("rto_rate_max_pct"), 15, measured({ value: 0.15 })).state).toBe("ok");
    expect(judge(rule("rto_rate_max_pct"), 15, measured({ value: 0.1501 })).state).toBe("ok");
    expect(judge(rule("rto_rate_max_pct"), 15, measured({ value: 0.1506 })).state).toBe("crossed");
  });
});
