import { describe, expect, it } from "vitest";
import type { ExpenseTotals } from "@/lib/costs/expenses";
import { buildStatement, combineStatus, type StatementInputs } from "./profit-statement";
import type { ProfitSummary } from "./profitability";

const bucket = (actual: number, estimated: number, actualOrders: number, estimatedOrders: number, missingOrders: number) => ({ actual, estimated, actualOrders, estimatedOrders, missingOrders });

/** 100 orders, 10 of which came back: everything known, from reports. */
const COMPLETE: ProfitSummary = {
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
  shipping: { ...bucket(5400, 0, 90, 0, 0) },
  rtoCost: { ...bucket(1500, 0, 10, 0, 0) },
  paymentFees: { actual: 1800, estimated: 0, orders: 50, actualOrders: 50, estimatedOrders: 0, missingOrders: 0 },
};

const EXPENSES: ExpenseTotals = { fixed: 20000, other: 3000, lines: [{ category: "Rent", isFixed: true, amount: 20000 }, { category: "Photoshoot", isFixed: false, amount: 3000 }] };

const inputs = (over: Partial<StatementInputs> = {}): StatementInputs => ({
  profit: COMPLETE,
  ordersCovered: "complete",
  shipmentsImported: true,
  ads: { spend: 12000, covered: "complete" },
  expenses: EXPENSES,
  ...over,
});

const line = (statement: ReturnType<typeof buildStatement>, key: string) => statement.lines.find((entry) => entry.key === key)!;

describe("combining how far to trust a total", () => {
  it("is Partial when anything is missing or partial, Estimated when anything is estimated, else Calculated", () => {
    expect(combineStatus([])).toBe("calculated");
    expect(combineStatus(["actual", "actual"])).toBe("calculated");
    expect(combineStatus(["actual", "calculated"])).toBe("calculated");
    expect(combineStatus(["calculated", "estimated"])).toBe("estimated");
    expect(combineStatus(["estimated", "partial"])).toBe("partial");
    expect(combineStatus(["actual", "missing"])).toBe("partial");
    expect(combineStatus(["missing", "missing"])).toBe("partial");
  });
});

describe("the walk to contribution, with everything known", () => {
  const s = buildStatement(inputs());

  it("takes the orders that came back out of revenue, then each cost, to the contribution", () => {
    expect(s.keptRevenue).toBe(90000);
    // 90,000 − 36,000 − 1,080 − 900 − 450 − 5,400 − 1,500 − 1,800
    expect(s.contributionBeforeMarketing).toBe(42870);
    expect(s.contribution).toBe(30870);
    expect(s.operatingProfit).toBe(7870);
  });

  it("works out the margin, the break-even ROAS and the contribution per order from those", () => {
    expect(s.margin).toBeCloseTo(30870 / 90000, 10);
    expect(s.marginBeforeMarketing).toBeCloseTo(42870 / 90000, 10);
    expect(s.breakEvenRoas).toBeCloseTo(90000 / 42870, 10);
    expect(s.perOrder).toBe(343);
  });

  it("lists the lines in the order of the walk, subtotals between", () => {
    expect(s.lines.map((entry) => entry.key)).toEqual([
      "net_revenue", "rto_revenue", "kept_revenue", "cogs", "gross_margin", "packaging", "warehouse", "other", "shipping", "rto_cost", "payment_fees",
      "contribution_before_marketing", "marketing", "contribution", "fixed_expenses", "other_expenses", "operating_profit", "gst",
    ]);
    expect(line(s, "gross_margin").amount).toBe(54000);
  });

  it("says every figure is read or calculated, so the contribution is Calculated and nothing is left out", () => {
    expect(s.status).toBe("calculated");
    expect(s.profitStatus).toBe("calculated");
    expect(s.notIncluded).toEqual([]);
    expect(s.estimated).toEqual([]);
    expect(s.partial).toEqual([]);
    expect(line(s, "shipping").status).toBe("actual");
    expect(line(s, "marketing").status).toBe("actual");
  });

  it("shows the GST as a memo beside the walk, not taken off it", () => {
    expect(line(s, "gst")).toMatchObject({ kind: "memo", amount: 8000 });
    expect(line(s, "gst").basis).toMatch(/include GST/);
  });
});

describe("when a cost can't be known", () => {
  it("leaves out a product cost nobody has set, adds up the rest, and says the contribution is partial", () => {
    const s = buildStatement(inputs({ profit: { ...COMPLETE, cogs: { actual: 0, estimated: 0, uncostedValue: 90000, baseValue: 90000, unitsCosted: 0, units: 270 } } }));
    const cogs = line(s, "cogs");
    expect(cogs).toMatchObject({ amount: null, status: "missing" });
    expect(cogs.basis).toMatch(/No product cost is set/);
    expect(line(s, "gross_margin").basis).toMatch(/not a margin/);
    expect(s.contributionBeforeMarketing).toBe(42870 + 36000);
    expect(s.status).toBe("partial");
    expect(s.notIncluded).toContain("Product cost (COGS)");
  });

  it("is partial, with the share that is known, when only some SKUs have a cost", () => {
    const profit = { ...COMPLETE, cogs: { actual: 30000, estimated: 0, uncostedValue: 15000, baseValue: 90000, unitsCosted: 225, units: 270 } };
    const s = buildStatement(inputs({ profit }));
    expect(line(s, "cogs")).toMatchObject({ amount: 30000, status: "partial" });
    expect(line(s, "cogs").basis).toMatch(/83% of the units sold have a cost.*17% of sales value/);
    expect(s.partial).toContain("Product cost (COGS)");
    expect(s.status).toBe("partial");
  });

  it("marks a store-wide product cost as an estimate", () => {
    const s = buildStatement(inputs({ profit: { ...COMPLETE, cogs: { actual: 30000, estimated: 6000, uncostedValue: 0, baseValue: 90000, unitsCosted: 270, units: 270 } } }));
    expect(line(s, "cogs")).toMatchObject({ amount: 36000, status: "estimated" });
    expect(line(s, "cogs").basis).toMatch(/17% of the total comes from the store-wide estimate/);
    expect(s.status).toBe("estimated");
    expect(s.estimated).toEqual(["Product cost (COGS)"]);
  });

  it("can't take returned orders out of revenue without a shipments report, and says revenue is overstated", () => {
    const s = buildStatement(inputs({ shipmentsImported: false, profit: { ...COMPLETE, rtoOrders: 0, rtoRevenue: 0, keptRevenue: 100000, keptOrders: 100, parcelOrders: 0, rtoCost: bucket(0, 0, 0, 0, 0), shipping: bucket(0, 7000, 0, 100, 0) } }));
    expect(line(s, "rto_revenue")).toMatchObject({ amount: null, status: "missing" });
    expect(line(s, "rto_revenue").basis).toMatch(/overstated/);
    expect(line(s, "rto_cost")).toMatchObject({ amount: null, status: "missing" });
    expect(line(s, "shipping")).toMatchObject({ amount: 7000, status: "estimated" });
    expect(s.status).toBe("partial");
    expect(s.notIncluded).toEqual(expect.arrayContaining(["Orders that came back (RTO)", "Cost of orders that came back (RTO)"]));
  });

  it("is partial when some orders have no parcel yet and so can't be known to have come back", () => {
    const s = buildStatement(inputs({ profit: { ...COMPLETE, parcelOrders: 94 } }));
    expect(line(s, "rto_revenue")).toMatchObject({ amount: 10000, status: "partial" });
    expect(line(s, "rto_revenue").basis).toMatch(/6 orders have no parcel in the report yet/);
  });

  it("mixes a courier's real charge with an estimate, and is partial where some orders have neither", () => {
    const mixed = buildStatement(inputs({ profit: { ...COMPLETE, shipping: bucket(4000, 700, 60, 10, 0) } }));
    expect(line(mixed, "shipping")).toMatchObject({ amount: 4700, status: "estimated" });
    expect(line(mixed, "shipping").basis).toMatch(/courier's charge for 60 orders, an estimate from Cost Master for 10 orders/);
    const gaps = buildStatement(inputs({ profit: { ...COMPLETE, shipping: bucket(4000, 0, 60, 0, 30) } }));
    expect(line(gaps, "shipping")).toMatchObject({ amount: 4000, status: "partial" });
    expect(line(gaps, "shipping").basis).toMatch(/Known for 60 of 90 orders; the other 30 orders have neither/);
  });

  it("leaves payment fees out when there is neither a gateway report nor an estimate for the orders paid online", () => {
    const s = buildStatement(inputs({ profit: { ...COMPLETE, paymentFees: { actual: 0, estimated: 0, orders: 50, actualOrders: 0, estimatedOrders: 0, missingOrders: 50 } } }));
    expect(line(s, "payment_fees")).toMatchObject({ amount: null, status: "missing" });
    expect(s.notIncluded).toContain("Payment gateway fees");
  });

  it("charges no payment fee, and says why, when nothing was paid online", () => {
    const s = buildStatement(inputs({ profit: { ...COMPLETE, paymentFees: { actual: 0, estimated: 0, orders: 0, actualOrders: 0, estimatedOrders: 0, missingOrders: 0 } } }));
    expect(line(s, "payment_fees")).toMatchObject({ amount: 0, status: "calculated" });
    expect(line(s, "payment_fees").basis).toMatch(/No order was paid online/);
  });

  it("lists the per-order costs nobody has set as not included, without making the contribution partial for them alone", () => {
    const s = buildStatement(inputs({ profit: { ...COMPLETE, packaging: { cost: 0, ordersWithout: 100 }, warehouse: { cost: 0, ordersWithout: 100 }, other: { cost: 0, ordersWithout: 100 } } }));
    expect(line(s, "packaging")).toMatchObject({ amount: null, status: "missing" });
    expect(s.notIncluded).toEqual(expect.arrayContaining(["Packaging", "Warehouse and handling", "Other per-order costs"]));
    expect(s.contributionBeforeMarketing).toBe(42870 + 1080 + 900 + 450);
    expect(s.status).toBe("calculated");
  });

  it("is partial for a per-order cost that starts after some of the orders", () => {
    const s = buildStatement(inputs({ profit: { ...COMPLETE, packaging: { cost: 864, ordersWithout: 20 } } }));
    expect(line(s, "packaging")).toMatchObject({ amount: 864, status: "partial" });
    expect(line(s, "packaging").basis).toMatch(/Set for 80 of 100 orders/);
  });

  it("leaves marketing out, and the contribution partial, when no ad spend is imported for the period", () => {
    const s = buildStatement(inputs({ ads: { spend: 0, covered: "none" } }));
    expect(line(s, "marketing")).toMatchObject({ amount: null, status: "missing" });
    expect(s.contribution).toBe(s.contributionBeforeMarketing);
    expect(s.status).toBe("partial");
    expect(s.notIncluded).toContain("Marketing spend");
  });

  it("calls the spend partial when the ad reports cover only some of the period", () => {
    const s = buildStatement(inputs({ ads: { spend: 5000, covered: "partial" } }));
    expect(line(s, "marketing")).toMatchObject({ amount: 5000, status: "partial" });
    expect(s.status).toBe("partial");
  });
});

describe("below contribution", () => {
  it("won't work out operating profit until some expense is entered, and says contribution is not profit", () => {
    const s = buildStatement(inputs({ expenses: null }));
    expect(s.operatingProfit).toBeNull();
    expect(s.profitStatus).toBe("missing");
    expect(line(s, "fixed_expenses")).toMatchObject({ amount: null, status: "missing" });
    expect(line(s, "operating_profit").basis).toMatch(/Contribution is not profit/);
    expect(s.lines.some((entry) => entry.key === "other_expenses")).toBe(false);
  });

  it("takes fixed and other expenses off the contribution when they are entered", () => {
    const s = buildStatement(inputs());
    expect(line(s, "fixed_expenses").amount).toBe(20000);
    expect(line(s, "other_expenses").amount).toBe(3000);
    expect(s.operatingProfit).toBe(7870);
  });

  it("shows a fixed expense of zero, not a gap, when expenses exist but none apply to the period", () => {
    const s = buildStatement(inputs({ expenses: { fixed: 0, other: 0, lines: [] } }));
    expect(line(s, "fixed_expenses")).toMatchObject({ amount: 0, status: "actual" });
    expect(s.operatingProfit).toBe(s.contribution);
  });

  it("carries the contribution's doubt into the operating profit", () => {
    const s = buildStatement(inputs({ ads: { spend: 0, covered: "none" } }));
    expect(s.profitStatus).toBe("partial");
  });

  it("goes negative when the expenses are more than the contribution", () => {
    const s = buildStatement(inputs({ expenses: { fixed: 50000, other: 0, lines: [] } }));
    expect(s.operatingProfit).toBe(30870 - 50000);
  });
});

describe("the ratios", () => {
  it("has no break-even ROAS when there is nothing to pay for ads out of", () => {
    const s = buildStatement(inputs({ profit: { ...COMPLETE, cogs: { ...COMPLETE.cogs, actual: 95000 } } }));
    expect(s.contributionBeforeMarketing).toBeLessThan(0);
    expect(s.breakEvenRoas).toBeNull();
    expect(s.margin).toBeLessThan(0);
  });

  it("has no margin and no per-order figure for a period with no kept revenue", () => {
    const empty: ProfitSummary = {
      ...COMPLETE, orders: 0, keptOrders: 0, rtoOrders: 0, parcelOrders: 0, units: 0, netRevenue: 0, rtoRevenue: 0, keptRevenue: 0, gst: 0,
      cogs: { actual: 0, estimated: 0, uncostedValue: 0, baseValue: 0, unitsCosted: 0, units: 0 },
      packaging: { cost: 0, ordersWithout: 0 }, warehouse: { cost: 0, ordersWithout: 0 }, other: { cost: 0, ordersWithout: 0 },
      shipping: bucket(0, 0, 0, 0, 0), rtoCost: bucket(0, 0, 0, 0, 0), paymentFees: { actual: 0, estimated: 0, orders: 0, actualOrders: 0, estimatedOrders: 0, missingOrders: 0 },
    };
    const s = buildStatement(inputs({ profit: empty, ads: { spend: 0, covered: "complete" } }));
    expect(s.margin).toBeNull();
    expect(s.perOrder).toBeNull();
    expect(s.breakEvenRoas).toBeNull();
  });
});

describe("how much of the period the orders cover", () => {
  it("says nothing can be worked out when no orders are imported for the period", () => {
    const s = buildStatement(inputs({ ordersCovered: "none" }));
    expect(s.status).toBe("missing");
    expect(s.profitStatus).toBe("missing");
    expect(line(s, "net_revenue")).toMatchObject({ amount: null, status: "missing" });
    expect(line(s, "contribution")).toMatchObject({ amount: null, status: "missing" });
    expect(s.operatingProfit).toBeNull();
  });

  it("is partial when the orders cover only part of it", () => {
    const s = buildStatement(inputs({ ordersCovered: "partial" }));
    expect(line(s, "net_revenue").status).toBe("partial");
    expect(s.status).toBe("partial");
    expect(s.contribution).toBe(30870);
  });
});

describe("marketing spend split into Meta and Google", () => {
  const split = (meta: { spend: number; covered: "complete" | "partial" | "none" }, google: { spend: number; covered: "complete" | "partial" | "none" }) => ({ spend: meta.spend + google.spend, covered: "complete" as const, split: { meta, google } });

  it("shows each channel under the total without adding it again", () => {
    const s = buildStatement(inputs({ ads: split({ spend: 8000, covered: "complete" }, { spend: 4000, covered: "complete" }) }));
    const keys = s.lines.map((entry) => entry.key);
    expect(keys.slice(keys.indexOf("marketing"), keys.indexOf("marketing") + 3)).toEqual(["marketing", "marketing_meta", "marketing_google"]);
    expect(line(s, "marketing").amount).toBe(12000);
    expect(line(s, "marketing_meta")).toMatchObject({ kind: "part", amount: 8000, status: "actual" });
    expect(line(s, "marketing_google")).toMatchObject({ kind: "part", amount: 4000, status: "actual" });
    expect(s.contribution).toBe(30870);
    expect(s.notIncluded).toEqual([]);
  });

  it("marks a channel with no spend imported Missing (not zero) and says the total is the other channel's only", () => {
    const s = buildStatement(inputs({ ads: split({ spend: 12000, covered: "complete" }, { spend: 0, covered: "none" }) }));
    expect(line(s, "marketing_google")).toMatchObject({ amount: null, status: "missing" });
    expect(line(s, "marketing_google").basis).toMatch(/not in the total/);
    expect(line(s, "marketing").basis).toMatch(/Google Ads has no spend imported/);
    expect(line(s, "marketing_meta").amount).toBe(12000);
  });

  it("marks a channel whose reports cover part of the period Partial", () => {
    const s = buildStatement(inputs({ ads: split({ spend: 8000, covered: "partial" }, { spend: 4000, covered: "complete" }) }));
    expect(line(s, "marketing_meta").status).toBe("partial");
    expect(line(s, "marketing_meta").basis).toMatch(/only part of this period/);
  });

  it("adds no channel lines when no split is given", () => {
    expect(buildStatement(inputs()).lines.some((entry) => entry.kind === "part")).toBe(false);
  });
});

describe("the RTO line and the orders with no parcel", () => {
  it("links to the list of orders with no parcel, and says the loss is a minimum, when some orders have no parcel", () => {
    const s = buildStatement(inputs({ profit: { ...COMPLETE, parcelOrders: COMPLETE.orders - 4 } }));
    expect(line(s, "rto_revenue").status).toBe("partial");
    expect(line(s, "rto_revenue").basis).toMatch(/4 orders have no parcel.*minimum/);
    expect(line(s, "rto_revenue").link).toEqual({ href: "/operations/unmatched-orders", label: "See the orders with no parcel" });
  });

  it("has no link when every order has a parcel", () => {
    const s = buildStatement(inputs({ profit: { ...COMPLETE, parcelOrders: COMPLETE.orders } }));
    expect(line(s, "rto_revenue").link).toBeUndefined();
  });
});
