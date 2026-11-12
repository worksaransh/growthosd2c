import { describe, expect, it } from "vitest";
import { profitTiles } from "./profit-kpis";
import { buildStatement, type StatementInputs } from "./profit-statement";
import type { ProfitSummary } from "./profitability";

const bucket = (actual: number, estimated: number, actualOrders: number, estimatedOrders: number, missingOrders: number) => ({ actual, estimated, actualOrders, estimatedOrders, missingOrders });

const SUMMARY: ProfitSummary = {
  orders: 100,
  keptOrders: 90,
  rtoOrders: 10,
  parcelOrders: 100,
  units: 270,
  netRevenue: 100000,
  rtoRevenue: 10000,
  keptRevenue: 90000,
  gst: 8000,
  cogs: { actual: 36000, estimated: 0, uncostedValue: 0, baseValue: 90000, unitsCosted: 270, units: 270 },
  packaging: { cost: 1080, ordersWithout: 0 },
  warehouse: { cost: 900, ordersWithout: 0 },
  other: { cost: 450, ordersWithout: 0 },
  shipping: bucket(5400, 0, 90, 0, 0),
  rtoCost: bucket(1500, 0, 10, 0, 0),
  paymentFees: { actual: 1800, estimated: 0, orders: 50, actualOrders: 50, estimatedOrders: 0, missingOrders: 0 },
};

const inputs = (over: Partial<StatementInputs> = {}): StatementInputs => ({
  profit: SUMMARY,
  ordersCovered: "complete",
  shipmentsImported: true,
  ads: { spend: 12000, covered: "complete" },
  expenses: { fixed: 20000, other: 3000, lines: [] },
  ...over,
});

const noCosts: ProfitSummary = { ...SUMMARY, cogs: { actual: 0, estimated: 0, uncostedValue: 90000, baseValue: 90000, unitsCosted: 0, units: 270 } };

describe("the profitability tiles", () => {
  const current = buildStatement(inputs());
  const previous = buildStatement(inputs({ profit: { ...SUMMARY, keptRevenue: 80000, netRevenue: 90000, rtoRevenue: 10000, cogs: { ...SUMMARY.cogs, actual: 32000 } }, ads: { spend: 10000, covered: "complete" } }));
  const tiles = profitTiles({ current, previous, noOrders: false });

  it("carries the statement's figures with their trust labels", () => {
    expect(tiles.contribution).toMatchObject({ value: 30870, unit: "inr", status: "calculated" });
    expect(tiles.kept_revenue.value).toBe(90000);
    expect(tiles.before_marketing.value).toBe(42870);
    expect(tiles.marketing).toMatchObject({ value: 12000, status: "actual" });
    expect(tiles.cogs).toMatchObject({ value: 36000 });
    expect(tiles.operating_profit.value).toBe(7870);
    expect(tiles.margin.value).toBeCloseTo(30870 / 90000, 10);
    expect(tiles.break_even_roas).toMatchObject({ unit: "ratio", polarity: "lower_is_better" });
    expect(tiles.break_even_roas.value).toBeCloseTo(90000 / 42870, 10);
  });

  it("gives the comparison period's figure when both periods are whole", () => {
    expect(tiles.contribution.previous).toBe(previous.contribution);
    expect(tiles.kept_revenue.previous).toBe(80000);
    expect(tiles.operating_profit.previous).toBe(previous.operatingProfit);
  });

  it("gives no comparison when either period is partial or missing", () => {
    const partial = buildStatement(inputs({ ads: { spend: 0, covered: "none" } }));
    expect(profitTiles({ current, previous: partial, noOrders: false }).contribution.previous).toBeNull();
    expect(profitTiles({ current: partial, previous: current, noOrders: false }).contribution.previous).toBeNull();
    const half = buildStatement(inputs({ ordersCovered: "partial" }));
    expect(profitTiles({ current: half, previous: current, noOrders: false }).kept_revenue.previous).toBeNull();
  });

  it("keeps the doubt: a partly known contribution is labelled Partial", () => {
    const gappy = buildStatement(inputs({ ads: { spend: 5000, covered: "partial" } }));
    expect(profitTiles({ current: gappy, previous: current, noOrders: false }).contribution.status).toBe("partial");
  });

  it("shows nothing, and says so, when the period has no orders", () => {
    const empty = profitTiles({ current: buildStatement(inputs({ ordersCovered: "none" })), previous: current, noOrders: true });
    for (const tile of Object.values(empty)) {
      expect(tile.value).toBeNull();
      expect(tile.status).toBe("missing");
      expect(tile.reason).toBe("No orders in this period");
    }
  });
});

describe("when no product cost is set", () => {
  const blocked = profitTiles({ current: buildStatement(inputs({ profit: noCosts })), previous: buildStatement(inputs()), noOrders: false });

  it("shows no margin, contribution, break-even ROAS or per-order figure, because it would only repeat the revenue", () => {
    for (const key of ["contribution", "margin", "before_marketing", "margin_before", "break_even_roas", "per_order", "operating_profit"]) {
      expect(blocked[key].value, key).toBeNull();
      expect(blocked[key].status, key).toBe("missing");
      expect(blocked[key].previous, key).toBeNull();
      expect(blocked[key].reason, key).toMatch(/Product costs aren't set, so this would only repeat the revenue/);
    }
  });

  it("still shows what doesn't depend on product costs", () => {
    expect(blocked.kept_revenue.value).toBe(90000);
    expect(blocked.marketing.value).toBe(12000);
    expect(blocked.rto_revenue.value).toBe(10000);
    expect(blocked.cogs).toMatchObject({ value: null, status: "missing" });
  });

  it("is not triggered when a few SKUs have a cost: a partial margin is shown, labelled Partial", () => {
    const some = { ...SUMMARY, cogs: { actual: 20000, estimated: 0, uncostedValue: 30000, baseValue: 90000, unitsCosted: 150, units: 270 } };
    const tiles = profitTiles({ current: buildStatement(inputs({ profit: some })), previous: buildStatement(inputs()), noOrders: false });
    expect(tiles.contribution.value).not.toBeNull();
    expect(tiles.contribution.status).toBe("partial");
  });

  it("is not triggered when nothing was sold", () => {
    const none: ProfitSummary = {
      ...SUMMARY, orders: 3, keptOrders: 0, rtoOrders: 3, units: 0, keptRevenue: 0, rtoRevenue: 600, netRevenue: 600,
      cogs: { actual: 0, estimated: 0, uncostedValue: 0, baseValue: 0, unitsCosted: 0, units: 0 },
    };
    const tiles = profitTiles({ current: buildStatement(inputs({ profit: none })), previous: buildStatement(inputs()), noOrders: false });
    expect(tiles.contribution.value).not.toBeNull();
    expect(tiles.contribution.reason).toBeUndefined();
  });
});
