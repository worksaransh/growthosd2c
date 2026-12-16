import { describe, expect, it } from "vitest";
import {
  computeDelta,
  formatInr,
  formatInrCompact,
  formatInteger,
  formatKpiValue,
  formatPercent,
  formatRatio,
} from "./format";

describe("currency and number formatting", () => {
  it("groups rupees the Indian way", () => {
    expect(formatInr(1284560)).toBe("₹12,84,560");
    expect(formatInr(0)).toBe("₹0");
    expect(formatInr(-5230)).toBe("-₹5,230");
    expect(formatInteger(12845600)).toBe("1,28,45,600");
  });

  it("uses lakh and crore in compact form, including at rounding boundaries", () => {
    expect(formatInrCompact(1284560)).toBe("₹12.8L");
    expect(formatInrCompact(12400000)).toBe("₹1.2Cr");
    expect(formatInrCompact(9999999)).toBe("₹1Cr");
    expect(formatInrCompact(45000)).toBe("₹45K");
    expect(formatInrCompact(950)).toBe("₹950");
    expect(formatInrCompact(-1284560)).toBe("-₹12.8L");
  });

  it("formats rates and ratios", () => {
    expect(formatPercent(0.142)).toBe("14.2%");
    expect(formatPercent(0.1, 0)).toBe("10%");
    expect(formatRatio(2.964)).toBe("2.96x");
  });

  it("dispatches by KPI unit", () => {
    expect(formatKpiValue("inr", 1284560)).toBe("₹12,84,560");
    expect(formatKpiValue("integer", 1024)).toBe("1,024");
    expect(formatKpiValue("percent", 0.158)).toBe("15.8%");
    expect(formatKpiValue("ratio", 3)).toBe("3.00x");
    expect(formatKpiValue("days", 3.44)).toBe("3.4 days");
    expect(formatKpiValue("days", 1)).toBe("1.0 day");
  });
});

describe("computeDelta", () => {
  it("reports a relative change for money and counts", () => {
    expect(computeDelta("inr", 1142000, 1000000, "higher_is_better")).toEqual({
      direction: "up",
      tone: "good",
      label: "+14.2%",
    });
    expect(computeDelta("integer", 90, 100, "higher_is_better")).toEqual({
      direction: "down",
      tone: "bad",
      label: "−10.0%",
    });
  });

  it("judges good or bad by polarity, not direction", () => {
    expect(computeDelta("inr", 420, 350, "lower_is_better")).toMatchObject({ direction: "up", tone: "bad" });
    expect(computeDelta("inr", 300, 350, "lower_is_better")).toMatchObject({ direction: "down", tone: "good" });
  });

  it("never colors a neutral metric good or bad", () => {
    expect(computeDelta("inr", 1280, 1000, "neutral")).toEqual({ direction: "up", tone: "neutral", label: "+28.0%" });
  });

  it("reports rates in percentage points", () => {
    expect(computeDelta("percent", 0.158, 0.112, "lower_is_better")).toEqual({
      direction: "up",
      tone: "bad",
      label: "+4.6 pp",
    });
  });

  it("treats a negligible change as flat", () => {
    expect(computeDelta("inr", 100.01, 100, "higher_is_better")).toEqual({
      direction: "flat",
      tone: "neutral",
      label: "0.0%",
    });
  });

  it("refuses to invent a relative change from a zero or invalid baseline", () => {
    expect(computeDelta("inr", 500, 0, "higher_is_better")).toBeNull();
    expect(computeDelta("inr", Number.NaN, 100, "higher_is_better")).toBeNull();
    expect(computeDelta("integer", 5, Number.POSITIVE_INFINITY, "higher_is_better")).toBeNull();
  });

  it("still reports percentage points from a zero baseline", () => {
    expect(computeDelta("percent", 0.05, 0, "lower_is_better")).toMatchObject({ label: "+5.0 pp", tone: "bad" });
  });
});
