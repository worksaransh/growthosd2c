import { describe, expect, it } from "vitest";
import * as f from "./formulas";

describe("ratio", () => {
  it("divides, and says nothing when there is nothing to divide by", () => {
    expect(f.ratio(1, 4)).toBe(0.25);
    expect(f.ratio(5, 0)).toBeNull();
    expect(f.ratio(0, 0)).toBeNull();
    expect(f.ratio(Number.NaN, 3)).toBeNull();
    expect(f.ratio(0, 7)).toBe(0);
  });
});

describe("sales formulas", () => {
  const parts = { gross: 10_000, discounts: 1_000, cancellations: 500, refunds: 250 };

  it("net revenue is gross less discounts, cancellations and refunds", () => {
    expect(f.netRevenue(parts)).toBe(8_250);
    expect(f.netRevenue({ gross: 0, discounts: 0, cancellations: 0, refunds: 0 })).toBe(0);
    expect(f.netRevenue({ gross: 100.1, discounts: 0.05, cancellations: 0, refunds: 0.03 })).toBe(100.02);
  });

  it("average order value and units per transaction use the orders that stood", () => {
    expect(f.aov(8_250, 33)).toBe(250);
    expect(f.aov(100, 3)).toBe(33.33);
    expect(f.aov(100, 0)).toBeNull();
    expect(f.upt(66, 33)).toBe(2);
    expect(f.upt(0, 0)).toBeNull();
  });

  it("rates are fractions of the right whole", () => {
    expect(f.discountRate(1_000, 10_000)).toBe(0.1);
    expect(f.cancellationRate(2, 40)).toBe(0.05);
    expect(f.refundRate(250, parts)).toBeCloseTo(250 / 8_500, 10);
    expect(f.codShare(18, 36)).toBe(0.5);
    expect(f.repeatRate(30, 120)).toBe(0.25);
    expect(f.cancellationRate(0, 0)).toBeNull();
  });

  it("change is relative to the earlier figure, and absent without one", () => {
    expect(f.change(110, 100)).toBeCloseTo(0.1);
    expect(f.change(90, 100)).toBeCloseTo(-0.1);
    expect(f.change(5, 0)).toBeNull();
    expect(f.change(null, 100)).toBeNull();
    expect(f.change(100, null)).toBeNull();
    expect(f.change(50, -100)).toBeCloseTo(1.5);
  });
});

describe("marketing formulas", () => {
  it("ROAS is what a platform reports per rupee; MER is all net revenue per rupee", () => {
    expect(f.roas(50_000, 20_000)).toBe(2.5);
    expect(f.mer(120_000, 20_000)).toBe(6);
    expect(f.roas(100, 0)).toBeNull();
    expect(f.mer(100, 0)).toBeNull();
  });

  it("CAC counts new customers and cost per purchase counts orders, so they differ", () => {
    expect(f.cac(20_000, 80)).toBe(250);
    expect(f.costPerPurchase(20_000, 200)).toBe(100);
    expect(f.cac(20_000, 0)).toBeNull();
    expect(f.costPerPurchase(0, 0)).toBeNull();
  });

  it("click-through rate, cost per click and cost per thousand impressions", () => {
    expect(f.ctr(250, 10_000)).toBe(0.025);
    expect(f.cpc(1_000, 400)).toBe(2.5);
    expect(f.cpm(1_000, 50_000)).toBe(20);
    expect(f.ctr(1, 0)).toBeNull();
    expect(f.cpm(1_000, 0)).toBeNull();
  });
});

describe("operations formulas", () => {
  it("delivery rate and return rate are shares of the parcels whose journey has ended, and add up to one", () => {
    expect(f.deliveryRate(80, 20)).toBe(0.8);
    expect(f.rtoRate(20, 80)).toBe(0.2);
    expect(f.deliveryRate(7, 3)! + f.rtoRate(3, 7)!).toBeCloseTo(1, 12);
  });

  it("say nothing while no parcel has finished its journey (parcels still on the way are not 0%)", () => {
    expect(f.deliveryRate(0, 0)).toBeNull();
    expect(f.rtoRate(0, 0)).toBeNull();
  });

  it("failed-delivery rate leaves cancelled parcels out of what it divides by", () => {
    expect(f.ndrRate(30, 110, 10)).toBe(0.3);
    expect(f.ndrRate(0, 10, 10)).toBeNull();
  });

  it("cost per shipment divides by the parcels that came with a charge, not all of them", () => {
    expect(f.costPerShipment(6_500, 100)).toBe(65);
    expect(f.costPerShipment(0, 0)).toBeNull();
    expect(f.shippingCostShare(6_500, 100_000)).toBe(0.065);
    expect(f.shippingCostShare(6_500, 0)).toBeNull();
  });
});
