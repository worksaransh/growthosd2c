import { describe, expect, it } from "vitest";
import { deliveredRevenue, deliveredRoas, type OrderOutcome } from "./delivered-revenue";

const rates = { cod: 0.3, prepaid: 0.05, overall: 0.2 };
const o = (paymentType: OrderOutcome["paymentType"], netRevenue: number, outcome: OrderOutcome["outcome"]): OrderOutcome => ({ paymentType, netRevenue, outcome });

describe("deliveredRevenue", () => {
  it("counts delivered in full, returned as nothing, and open orders at the expected kept share", () => {
    const r = deliveredRevenue([o("cod", 1000, "delivered"), o("cod", 500, "returned"), o("cod", 1000, "open"), o("prepaid", 1000, "open")], rates)!;
    expect(r.netRevenue).toBe(3500);
    expect(r.deliveredRevenue).toBe(1000);
    expect(r.returnedRevenue).toBe(500);
    expect(r.openRevenue).toBe(2000);
    expect(r.openKept).toBe(700 + 950);
    expect(r.keptRevenue).toBe(2650);
    expect(r.orders).toEqual({ delivered: 1, returned: 1, open: 2 });
    expect(r.estimated).toBe(true);
  });
  it("is exact, not estimated, when every order has an outcome", () => {
    const r = deliveredRevenue([o("cod", 1000, "delivered"), o("prepaid", 400, "returned")], rates)!;
    expect(r.estimated).toBe(false);
    expect(r.keptRevenue).toBe(1000);
  });
  it("falls back to the overall rate for an order with no payment type, and gives up with no rate at all", () => {
    expect(deliveredRevenue([o(null, 1000, "open")], rates)!.openKept).toBe(800);
    expect(deliveredRevenue([o(null, 1000, "open")], { cod: null, prepaid: null, overall: null })).toBeNull();
  });
  it("divides by spend and needs some", () => {
    expect(deliveredRoas(3000, 1000)).toBe(3);
    expect(deliveredRoas(3000, 0)).toBeNull();
  });
});
