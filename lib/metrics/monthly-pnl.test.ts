import { describe, expect, it } from "vitest";
import { cleanEntry, cleanMonth } from "@/lib/costs/monthly";
import { buildMonthlyPnl, monthsOfRange, type MonthInput } from "./monthly-pnl";

const sales = { netOrders: 378, gross: 326_405, personalization: 0, discounts: 6_964, cancellations: 0, refunds: 8_617, shipping: 28_677 };
const september = (bills: [string, number][], spend: { meta: number | null; google: number | null } = { meta: null, google: null }): MonthInput => ({
  month: "2026-09",
  sales,
  adSpend: spend,
  bills: new Map(bills),
});
const row = (rows: ReturnType<typeof buildMonthlyPnl>, key: string) => rows.find((entry) => entry.key === key);

describe("monthly P&L", () => {
  it("takes the GST out of Shopify's amounts and says that is a calculation", () => {
    const rows = buildMonthlyPnl([september([])], { gstRate: 0.18 });
    expect(row(rows, "gross")?.months[0]).toEqual({ value: 276_614.41, basis: "calculated" });
    expect(row(rows, "revenue")?.months[0].value).toBe(287_712.72);
    expect(row(rows, "orders")?.months[0]).toEqual({ value: 378, basis: "shopify" });
  });

  it("shows engraving as its own revenue line, out of goods sold, without changing the total", () => {
    const withEngraving: MonthInput = { ...september([]), sales: { ...sales, personalization: 9_500 } };
    const rows = buildMonthlyPnl([withEngraving], { gstRate: 0.18 });
    expect(row(rows, "engraving")?.months[0]).toEqual({ value: 8_050.85, basis: "calculated" });
    expect(row(rows, "gross")?.months[0].value).toBe(268_563.56);
    expect(row(rows, "revenue")?.months[0].value).toBe(287_712.72);
  });

  it("shows a cost line nobody entered as missing, not zero, and leaves an all-empty line out", () => {
    const rows = buildMonthlyPnl([september([["forward_freight", 32_703.04]])], { gstRate: 0.18 });
    expect(row(rows, "forward_freight")?.months[0]).toEqual({ value: 32_703.04, basis: "bill" });
    expect(row(rows, "rto_freight")).toBeUndefined();
    expect(row(rows, "shipment_total")?.covers).toEqual({ have: 1, of: 6 });
    expect(row(rows, "gateway_total")?.months[0]).toEqual({ value: null, basis: "missing" });
  });

  it("reads ad spend from the platform data when no bill is entered, and the bill when there is one", () => {
    const fromPlatform = buildMonthlyPnl([september([], { meta: 181_056.23, google: 31_888.96 })], { gstRate: 0.18 });
    expect(row(fromPlatform, "meta_ads")?.months[0]).toEqual({ value: 181_056.23, basis: "platform" });
    const billed = buildMonthlyPnl([september([["meta_ads", 180_000]], { meta: 181_056.23, google: null })], { gstRate: 0.18 });
    expect(row(billed, "meta_ads")?.months[0]).toEqual({ value: 180_000, basis: "bill" });
  });

  it("calls the net result partial while a whole section has no bills, and gives net profit only with product cost", () => {
    const some = buildMonthlyPnl([september([["forward_freight", 1000]])], { gstRate: 0.18 });
    expect(row(some, "net_before_cogs")?.months[0].basis).toBe("partial");
    expect(row(some, "net_profit")?.months[0]).toEqual({ value: null, basis: "missing" });

    const all = buildMonthlyPnl(
      [september([["cogs", 100_000], ["forward_freight", 39_011], ["inward", 258], ["gokwik_cod", 1_465.03], ["meta_ads", 181_056.23], ["retainer", 7_500]])],
      { gstRate: 0.18 },
    );
    const before = row(all, "net_before_cogs")?.months[0];
    expect(before?.basis).toBe("calculated");
    expect(before?.value).toBe(58_422.46);
    expect(row(all, "net_profit")?.months[0].value).toBe(-41_577.54);
  });

  it("adds months into a total and works each line as a share of total revenue", () => {
    const two = [september([["forward_freight", 10_000]]), { ...september([["forward_freight", 20_000]]), month: "2026-10" }];
    const rows = buildMonthlyPnl(two, { gstRate: 0.18 });
    const freight = row(rows, "forward_freight");
    expect(freight?.total.value).toBe(30_000);
    expect(freight?.share).toBe(5.21);
  });

  it("has no revenue for a month with no orders, so nothing downstream is invented", () => {
    const rows = buildMonthlyPnl([{ month: "2026-08", sales: null, adSpend: { meta: null, google: null }, bills: new Map() }], { gstRate: 0.18 });
    expect(row(rows, "revenue")?.months[0].value).toBeNull();
    expect(row(rows, "net_before_cogs")?.months[0].value).toBeNull();
  });

  it("lists the months of a range, newest last, at most the number asked for", () => {
    expect(monthsOfRange("2026-08-15", "2026-10-02")).toEqual(["2026-08", "2026-09", "2026-10"]);
    expect(monthsOfRange("2025-01-01", "2026-12-31", 12)).toHaveLength(12);
  });
});

describe("a month's bills as typed", () => {
  it("works the brand's share out of a shared invoice", () => {
    expect(cleanEntry({ lineKey: "storage", invoiceTotal: "9,145", sharePercent: "50" })).toMatchObject({ amount: 4572.5, invoiceTotal: 9145, sharePercent: 50 });
  });
  it("asks for both the total and the share, or neither", () => {
    expect(() => cleanEntry({ lineKey: "storage", invoiceTotal: "9145" })).toThrow(/both/);
  });
  it("treats an empty line as nothing, and accepts rupee signs and commas", () => {
    expect(cleanEntry({ lineKey: "inward", amount: "" })).toBeNull();
    expect(cleanEntry({ lineKey: "inward", amount: "₹1,258.50" })?.amount).toBe(1258.5);
  });
  it("allows a minus only where a credit makes sense", () => {
    expect(cleanEntry({ lineKey: "cod_refunds", amount: "-548.99" })?.amount).toBe(-548.99);
    expect(() => cleanEntry({ lineKey: "forward_freight", amount: "-5" })).toThrow(/negative/);
  });
  it("rejects a line that doesn't exist and text that isn't a number", () => {
    expect(() => cleanEntry({ lineKey: "nope", amount: "1" })).toThrow();
    expect(() => cleanEntry({ lineKey: "inward", amount: "abc" })).toThrow(/number/);
  });
  it("turns a month into its first day", () => {
    expect(cleanMonth("2026-09")).toBe("2026-09-01");
    expect(cleanMonth("2026-09-17")).toBe("2026-09-01");
    expect(() => cleanMonth("soon")).toThrow();
  });
});
