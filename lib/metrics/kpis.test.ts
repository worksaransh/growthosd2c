import { describe, expect, it } from "vitest";
import { comparable, periodCoverage, salesTiles, type Coverage } from "./kpis";
import type { SalesSummary } from "./sales";

const summary = (n: number): SalesSummary => ({
  orders: n,
  cancelledOrders: 0,
  netOrders: n,
  gross: n * 100,
  discounts: 0,
  cancellations: 0,
  refunds: 0,
  netRevenue: n * 100,
  units: n,
  shipping: 0,
  taxes: 0,
  codOrders: 0,
  prepaidOrders: n,
});

const orders = (covered: Coverage, previousCovered: Coverage) => salesTiles({ current: summary(10), previous: summary(12), covered, previousCovered }).orders;

describe("a change against the earlier period", () => {
  it("is shown only when both periods are whole", () => {
    expect(orders("complete", "complete").previous).toBe(12);
    expect(comparable("complete", "complete")).toBe(true);
  });

  it("is withheld when the current period is only partly imported, such as the day still in progress", () => {
    // 10 orders so far against a full 12 would read as a fall that has not happened.
    expect(orders("partial", "complete").previous).toBeNull();
    expect(orders("partial", "complete").status).toBe("partial");
  });

  it("is withheld when the earlier period is partial or missing", () => {
    expect(orders("complete", "partial").previous).toBeNull();
    expect(orders("complete", "none").previous).toBeNull();
    expect(orders("partial", "partial").previous).toBeNull();
  });
});

describe("a tile for a period with no imported orders", () => {
  it("has no value, only the reason", () => {
    const tile = orders("none", "complete");
    expect(tile.value).toBeNull();
    expect(tile.previous).toBeNull();
    expect(tile.status).toBe("missing");
  });
});

describe("how much of a period the files cover", () => {
  it("counts a gap between files as missing", () => {
    const coverage = { from: "2026-01-01", to: "2026-03-31", gaps: [{ from: "2026-02-01", to: "2026-02-28" }] };
    expect(periodCoverage({ from: "2026-01-01", to: "2026-01-31" }, coverage)).toBe("complete");
    expect(periodCoverage({ from: "2026-02-01", to: "2026-02-28" }, coverage)).toBe("none");
    expect(periodCoverage({ from: "2026-01-15", to: "2026-03-15" }, coverage)).toBe("partial");
  });
});
