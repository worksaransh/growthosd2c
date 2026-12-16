import { describe, expect, it } from "vitest";
import { campaignFigures, norm } from "./campaign-orders";

describe("norm", () => {
  it("ignores case, spacing and padding so a tag matches the campaign name", () => {
    expect(norm("  BRAND-A |  Catalog Sales ")).toBe("brand-a | catalog sales");
    expect(norm(null)).toBe("");
  });
});

describe("campaignFigures", () => {
  const rates = { cod: 0.5, prepaid: null, overall: 0.5 };
  const order = (netRevenue: number, outcome: "delivered" | "returned" | "open") => ({ paymentType: "cod" as const, netRevenue, outcome });

  it("works delivered ROAS on revenue kept and marks it Calculated when every parcel is known", () => {
    const f = campaignFigures(1000, { conversionValue: null, spendWithValue: 0 }, [order(1000, "delivered"), order(500, "returned")], rates);
    expect(f).toMatchObject({ orders: 2, revenue: 1500, keptRevenue: 1000, deliveredRoas: 1, deliveredStatus: "calculated", roas: 1.5 });
  });

  it("marks it Estimated while a parcel is open, and Missing without a courier report or an order", () => {
    expect(campaignFigures(1000, { conversionValue: null, spendWithValue: 0 }, [order(1000, "open")], rates)).toMatchObject({ keptRevenue: 500, deliveredStatus: "estimated" });
    expect(campaignFigures(1000, { conversionValue: null, spendWithValue: 0 }, [order(1000, "delivered")], null)).toMatchObject({ keptRevenue: null, deliveredRoas: null, deliveredStatus: "missing" });
    expect(campaignFigures(1000, { conversionValue: null, spendWithValue: 0 }, [], rates)).toMatchObject({ orders: 0, deliveredRoas: null, deliveredStatus: "missing", costPerOrder: null });
  });

  it("shows Meta's ROAS as Missing, never zero, when Meta reported no purchase value", () => {
    expect(campaignFigures(1000, { conversionValue: null, spendWithValue: 0 }, [], rates)).toMatchObject({ platformRoas: null, platformStatus: "missing" });
    expect(campaignFigures(1000, { conversionValue: 0, spendWithValue: 1000 }, [], rates)).toMatchObject({ platformRoas: 0, platformStatus: "actual" });
    expect(campaignFigures(1000, { conversionValue: 800, spendWithValue: 400 }, [], rates)).toMatchObject({ platformRoas: 2, platformStatus: "partial" });
  });
});
