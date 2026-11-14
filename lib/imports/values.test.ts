import { describe, expect, it } from "vitest";
import { foreignCurrencyOf, foreignCurrencyOfHeader, hasCurrencyMarker, isBlank, parseBoolean, parseNumber, parsePercent } from "./values";

describe("parseNumber", () => {
  it("reads plain, grouped and decimal numbers", () => {
    expect(parseNumber("1234")).toBe(1234);
    expect(parseNumber("1,234")).toBe(1234);
    expect(parseNumber("1,234,567.89")).toBe(1234567.89);
    expect(parseNumber("12.50")).toBe(12.5);
    expect(parseNumber(".5")).toBe(0.5);
  });

  it("reads Indian digit grouping", () => {
    expect(parseNumber("12,34,567")).toBe(1234567);
    expect(parseNumber("1,23,45,678.90")).toBe(12345678.9);
    expect(parseNumber("99,999")).toBe(99999);
  });

  it("strips currency markers", () => {
    expect(parseNumber("₹1,200")).toBe(1200);
    expect(parseNumber("₹ 1,200.50")).toBe(1200.5);
    expect(parseNumber("Rs. 450")).toBe(450);
    expect(parseNumber("INR 99")).toBe(99);
    expect(parseNumber("1,000 INR")).toBe(1000);
    expect(parseNumber("$12.99")).toBe(12.99);
  });

  it("reads negatives, including accounting parentheses", () => {
    expect(parseNumber("-12")).toBe(-12);
    expect(parseNumber("(450.00)")).toBe(-450);
    expect(parseNumber("-₹5")).toBe(-5);
    expect(parseNumber("₹-5")).toBe(-5);
    expect(parseNumber("+7")).toBe(7);
  });

  it("refuses text that is not unambiguously a number", () => {
    expect(parseNumber("")).toBeNull();
    expect(parseNumber("   ")).toBeNull();
    expect(parseNumber("abc")).toBeNull();
    expect(parseNumber("12abc")).toBeNull();
    expect(parseNumber("1.2.3")).toBeNull();
    expect(parseNumber("2026-09-01")).toBeNull();
    expect(parseNumber("N/A")).toBeNull();
  });

  it("refuses a decimal comma rather than misreading it as thousands", () => {
    expect(parseNumber("12,5")).toBeNull();
    expect(parseNumber("1,23")).toBeNull();
    expect(parseNumber("1.234,56")).toBeNull();
  });
});

describe("parsePercent", () => {
  it("divides by 100 only when a % sign is present", () => {
    expect(parsePercent("12.5%")).toBeCloseTo(0.125);
    expect(parsePercent("100%")).toBe(1);
    expect(parsePercent("0.125")).toBe(0.125);
    expect(parsePercent("n/a%")).toBeNull();
  });
});

describe("parseBoolean", () => {
  it("reads common truthy and falsy words", () => {
    expect(parseBoolean("TRUE")).toBe(true);
    expect(parseBoolean(" yes ")).toBe(true);
    expect(parseBoolean("0")).toBe(false);
    expect(parseBoolean("No")).toBe(false);
    expect(parseBoolean("maybe")).toBeNull();
  });
});

describe("blank and currency helpers", () => {
  it("detects blanks and currency markers", () => {
    expect(isBlank("  ")).toBe(true);
    expect(isBlank(null)).toBe(true);
    expect(isBlank("0")).toBe(false);
    expect(hasCurrencyMarker("₹1,200")).toBe(true);
    expect(hasCurrencyMarker("1,200")).toBe(false);
  });
});

describe("foreignCurrencyOf and foreignCurrencyOfHeader", () => {
  it("names the currency of a value that isn't rupees", () => {
    expect(foreignCurrencyOf("USD 50")).toBe("USD");
    expect(foreignCurrencyOf("$50.25")).toBe("USD");
    expect(foreignCurrencyOf("US$ 1,200")).toBe("USD");
    expect(foreignCurrencyOf("€ 40")).toBe("EUR");
    expect(foreignCurrencyOf("£40")).toBe("GBP");
    expect(foreignCurrencyOf("(USD 12)")).toBe("USD");
    expect(foreignCurrencyOf("50 EUR")).toBe("EUR");
    expect(foreignCurrencyOf("AED 99")).toBe("AED");
  });

  it("leaves rupees, plain numbers and words alone", () => {
    for (const text of ["₹ 1,200", "Rs. 500", "INR 99", "1,234.50", "12", "", "Search - USD campaign", "usdz"]) expect(foreignCurrencyOf(text), text).toBeNull();
  });

  it("names the currency a column header declares", () => {
    expect(foreignCurrencyOfHeader("Amount spent (USD)")).toBe("USD");
    expect(foreignCurrencyOfHeader("Cost [EUR]")).toBe("EUR");
    expect(foreignCurrencyOfHeader("Amount spent ($)")).toBe("USD");
    expect(foreignCurrencyOfHeader("Spend GBP")).toBe("GBP");
  });

  it("leaves rupee and plain headers alone", () => {
    for (const header of ["Amount spent (INR)", "Amount spent", "Cost", "Purchases conversion value", "Cadence", "Day"]) expect(foreignCurrencyOfHeader(header), header).toBeNull();
  });
});
