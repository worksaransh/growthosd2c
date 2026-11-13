import { describe, expect, it } from "vitest";
import { DEFAULT_THRESHOLDS, assembleSkus, forecast, judge, sellable, sortByUrgency, stockAge, summarize, totalsOf, type Pace, type StockLine, type StockSku } from "./analysis";

const line = (over: Partial<StockLine> = {}): StockLine => ({ location: "", onHand: null, available: null, committed: null, incoming: null, unavailable: null, ...over });
const pace = (units30: number, units7 = 0, over: Partial<Pace> = {}): Pace => ({ units7, units30, lastSold: units30 > 0 ? "2026-10-31" : null, title: null, sku: "X", ...over });
const THRESHOLDS = DEFAULT_THRESHOLDS;

describe("what can be sold", () => {
  it("is the file's Available when it gives one", () => {
    expect(sellable(line({ available: 7, onHand: 20, committed: 3 }))).toBe(7);
    expect(sellable(line({ available: 0, onHand: 20 }))).toBe(0);
    expect(sellable(line({ available: -2 }))).toBe(-2);
  });

  it("is on hand less what is held for orders and what is damaged, when it doesn't", () => {
    expect(sellable(line({ onHand: 20, committed: 3, unavailable: 2 }))).toBe(15);
    expect(sellable(line({ onHand: 20 }))).toBe(20);
  });

  it("is unknown when the file gives neither", () => {
    expect(sellable(line({ committed: 3 }))).toBeNull();
    expect(sellable(line())).toBeNull();
  });
});

describe("adding a SKU's places up", () => {
  it("sums each quantity over the places, and leaves one null only when no place gives it", () => {
    const totals = totalsOf([line({ location: "A", onHand: 10, available: 8, committed: 2, incoming: 5 }), line({ location: "B", onHand: 4, available: 4 })]);
    expect(totals).toEqual({ onHand: 14, sellable: 12, committed: 2, incoming: 5, unavailable: null, partial: false });
  });

  it("says the total may be short when a place doesn't say how many can be sold", () => {
    const totals = totalsOf([line({ onHand: 10, available: 8 }), line({ committed: 1 })]);
    expect(totals.sellable).toBe(8);
    expect(totals.partial).toBe(true);
    // Nothing known anywhere is "unknown", not "partial".
    expect(totalsOf([line()])).toMatchObject({ sellable: null, partial: false });
  });
});

describe("where a SKU stands", () => {
  it("is out of stock at zero or below, whatever sold", () => {
    expect(judge(0, pace(40), THRESHOLDS)).toEqual({ status: "out", cover: 0, reason: null });
    expect(judge(-3, pace(0), THRESHOLDS).status).toBe("out");
    expect(judge(0, null, THRESHOLDS).status).toBe("out");
  });

  it("can't tell when the stock figure is missing or the sales pace isn't known, and says why", () => {
    expect(judge(null, pace(10), THRESHOLDS)).toEqual({ status: "unknown", cover: null, reason: "The stock file doesn't say how many can be sold." });
    expect(judge(10, null, THRESHOLDS)).toMatchObject({ status: "unknown", reason: "Orders for the latest 30 days aren't all imported, so the sales pace isn't known." });
  });

  it("has no sales when there is stock and nothing sold in 30 days", () => {
    expect(judge(120, pace(0), THRESHOLDS)).toEqual({ status: "dead", cover: null, reason: "Nothing sold in the latest 30 days." });
  });

  it("measures cover as what can be sold over the 30-day daily pace, and sorts it against the two limits, never on a line", () => {
    // 60 units in 30 days is 2 a day.
    expect(judge(20, pace(60), THRESHOLDS)).toMatchObject({ status: "low", cover: 10 });
    expect(judge(28, pace(60), THRESHOLDS)).toMatchObject({ status: "healthy", cover: 14 }); // exactly the low limit is not below it
    expect(judge(29, pace(60), THRESHOLDS).status).toBe("healthy");
    expect(judge(180, pace(60), THRESHOLDS)).toMatchObject({ status: "healthy", cover: 90 }); // exactly the high limit is not above it
    expect(judge(181, pace(60), THRESHOLDS).status).toBe("excess");
    expect(judge(20, pace(60), { lowDays: 5, overDays: 8 })).toMatchObject({ status: "excess", cover: 10 });
  });
});

describe("when stock runs out", () => {
  it("projects three paces from the 7- and 30-day sales, starting from the day the stock was counted", () => {
    // 7 units in 7 days is 1 a day; 60 in 30 days is 2 a day. 20 units last 20 days at the slower pace, 10 at the faster.
    const [slow, normal, fast] = forecast(20, "2026-10-31", pace(60, 7));
    expect(slow).toEqual({ name: "slow", perDay: 1, days: 20, outOn: "2026-11-20" });
    expect(normal).toEqual({ name: "normal", perDay: 2, days: 10, outOn: "2026-11-10" });
    expect(fast).toEqual({ name: "fast", perDay: 2, days: 10, outOn: "2026-11-10" });
    const [, , quicker] = forecast(20, "2026-10-31", pace(30, 21));
    expect(quicker).toMatchObject({ perDay: 3, outOn: "2026-11-06" }); // 20 / 3 = 6.67 days: the whole days it lasts
  });

  it("projects nothing for a pace of nothing, and the day itself for stock already out", () => {
    const [slow, normal, fast] = forecast(20, "2026-10-31", pace(30, 0));
    expect(slow).toEqual({ name: "slow", perDay: null, days: null, outOn: null });
    expect(normal).toMatchObject({ perDay: 1, days: 20 });
    expect(fast).toMatchObject({ perDay: 1, days: 20 });
    expect(forecast(0, "2026-10-31", pace(30, 7)).every((scenario) => scenario.outOn === "2026-10-31" && scenario.days === 0)).toBe(true);
    expect(forecast(50, "2026-10-31", pace(0, 0)).every((scenario) => scenario.outOn === null)).toBe(true);
  });

  it("projects nothing when the stock or the pace isn't known", () => {
    expect(forecast(null, "2026-10-31", pace(30)).every((scenario) => scenario.outOn === null && scenario.perDay === null)).toBe(true);
    expect(forecast(10, "2026-10-31", null).every((scenario) => scenario.outOn === null)).toBe(true);
  });
});

describe("putting stock and sales together", () => {
  const sku = (key: string, lines: StockLine[], over: Partial<StockSku> = {}): StockSku => ({ sku: key.toUpperCase(), skuKey: key, title: `${key} title`, source: "prozo", asOf: "2026-10-31", lines, ...over });
  const stock = [
    sku("pen", [line({ location: "Delhi", onHand: 36, available: 30, committed: 6 }), line({ location: "Mumbai", onHand: 24, available: 20 })]),
    sku("old", [line({ onHand: 120, available: 120 })]),
    sku("gone", [line({ onHand: 3, available: 0, committed: 3 })]),
  ];
  const sales = new Map<string, Pace>([
    ["pen", pace(60, 14, { sku: "PEN" })],
    ["gone", pace(30, 10, { sku: "GONE" })],
    ["uncounted", pace(45, 10, { sku: "UNC-1", title: "Uncounted thing", lastSold: "2026-10-30" })],
  ]);
  const costs = new Map<string, number>([["pen", 50], ["old", 10]]);
  const rows = assembleSkus({ stock, pace: sales, costs, thresholds: THRESHOLDS });
  const by = (key: string) => rows.find((row) => row.skuKey === key)!;

  it("lists every SKU that has a stock figure or has sold", () => {
    expect(rows.map((row) => row.skuKey).sort()).toEqual(["gone", "old", "pen", "uncounted"]);
  });

  it("works each SKU out: stock over its places, pace, cover, status, value at cost", () => {
    expect(by("pen")).toMatchObject({ onHand: 60, sellable: 50, committed: 6, status: "healthy", units30: 60, units7: 14, cover: 25, value: 3000, cost: 50 });
    expect(by("pen").velocity30).toBe(2);
    expect(by("pen").velocity7).toBe(2);
    expect(by("pen").locations).toEqual([{ location: "Delhi", onHand: 36, sellable: 30 }, { location: "Mumbai", onHand: 24, sellable: 20 }]);
    expect(by("pen").forecast[1]).toMatchObject({ name: "normal", days: 25, outOn: "2026-11-25" });
    expect(by("gone")).toMatchObject({ status: "out", cover: 0, sellable: 0 });
    // Stock and no sales at all in the 30 days: no sales, with its value.
    expect(by("old")).toMatchObject({ status: "dead", units30: 0, value: 1200, cover: null });
  });

  it("says a SKU that sold but is in no stock file has no stock figure, with what it sold", () => {
    expect(by("uncounted")).toMatchObject({ status: "no_stock_figure", sku: "UNC-1", title: "Uncounted thing", source: null, sellable: null, units30: 45, lastSold: "2026-10-30", value: null });
    expect(by("uncounted").reason).toBe("It sold in the latest 30 days but no stock file lists it.");
  });

  it("can't tell any pace when the orders for the days aren't all imported", () => {
    const unknown = assembleSkus({ stock, pace: null, costs, thresholds: THRESHOLDS });
    expect(unknown.map((row) => row.skuKey).sort()).toEqual(["gone", "old", "pen"]);
    expect(unknown.find((row) => row.skuKey === "pen")).toMatchObject({ status: "unknown", units30: null, cover: null });
    // Out of stock is still out, with no sales to compare it with.
    expect(unknown.find((row) => row.skuKey === "gone")?.status).toBe("out");
  });

  it("sorts the most urgent first, then by fewest days of cover, then by SKU", () => {
    const order = sortByUrgency(rows).map((row) => row.skuKey);
    expect(order).toEqual(["gone", "uncounted", "old", "pen"]);
    const more = sortByUrgency(
      assembleSkus({
        stock: [sku("b", [line({ available: 20 })]), sku("a", [line({ available: 20 })]), sku("c", [line({ available: 10 })])],
        pace: new Map([["a", pace(60)], ["b", pace(60)], ["c", pace(60)]]),
        costs: new Map(),
        thresholds: THRESHOLDS,
      }),
    ).map((row) => row.skuKey);
    expect(more).toEqual(["c", "a", "b"]);
  });

  it("totals what the Overview shows over the SKUs that have a stock figure, and what is valued at cost", () => {
    expect(summarize(rows)).toMatchObject({
      skus: 4,
      stocked: 3,
      onHand: 183,
      sellable: 170,
      committed: 9,
      incoming: 0,
      value: 4200,
      valued: 2,
      byStatus: { out: 1, low: 0, healthy: 1, excess: 0, dead: 1, unknown: 0, no_stock_figure: 1 },
    });
  });
});

describe("how old a count is", () => {
  it("is the days from the day it was counted to today, never negative", () => {
    expect(stockAge("2026-10-31", "2026-11-12")).toBe(12);
    expect(stockAge("2026-11-12", "2026-11-12")).toBe(0);
    expect(stockAge("2026-11-13", "2026-11-12")).toBe(0);
  });
});
