import { describe, expect, it } from "vitest";
import { backtest, fit, score, type Parcel } from "./rto-risk";

const parcel = (pincode: string, returned: boolean, type: "cod" | "prepaid" = "cod", day = 1, state = "Bihar"): Parcel => ({ pincode, state, paymentType: type, returned, at: new Date(Date.UTC(2026, 9, day)) });
const many = (count: number, make: (index: number) => Parcel) => Array.from({ length: count }, (_, index) => make(index));

describe("RTO risk score", () => {
  it("gives no score without any parcels", () => {
    expect(score(fit([]), { pincode: "800001", state: "Bihar", paymentType: "cod" })).toBeNull();
  });

  it("pulls a thin pincode toward its state, so two returned parcels can't claim 100%", () => {
    const parcels = [...many(80, (i) => parcel(`1000${i % 8}`, i % 5 === 0)), parcel("800001", true), parcel("800001", true)];
    const result = score(fit(parcels), { pincode: "800001", state: "Bihar", paymentType: "cod" })!;
    expect(result.level).toBe("pincode");
    expect(result.parcels).toBe(2);
    expect(result.returned).toBe(2);
    expect(result.percent).toBeLessThan(50);
    expect(result.percent).toBeGreaterThan(20);
  });

  it("trusts a pincode with many parcels, and falls back to the state, then the payment type, then overall", () => {
    const parcels = [...many(100, () => parcel("800001", true)), ...many(100, () => parcel("700001", false, "cod", 1, "Bengal"))];
    const model = fit(parcels);
    expect(score(model, { pincode: "800001", state: "Bihar", paymentType: "cod" })!.percent).toBeGreaterThan(85);
    expect(score(model, { pincode: "999999", state: "Bihar", paymentType: "cod" })!.level).toBe("state");
    expect(score(model, { pincode: "999999", state: "Kerala", paymentType: "cod" })!.level).toBe("payment type");
    expect(score(model, { pincode: "999999", state: "Kerala", paymentType: null })!.level).toBe("overall");
  });

  it("scores cash on delivery and prepaid separately for the same pincode", () => {
    const parcels = [...many(60, () => parcel("800001", true, "cod")), ...many(60, () => parcel("800001", false, "prepaid"))];
    const model = fit(parcels);
    const cod = score(model, { pincode: "800001", state: "Bihar", paymentType: "cod" })!.percent;
    const prepaid = score(model, { pincode: "800001", state: "Bihar", paymentType: "prepaid" })!.percent;
    expect(cod).toBeGreaterThan(80);
    expect(prepaid).toBeLessThan(20);
  });

  it("says there are too few parcels to check the model rather than reporting a number", () => {
    expect(backtest(many(40, (i) => parcel("800001", i % 2 === 0, "cod", 1 + (i % 20))))).toEqual({ enough: false, parcels: 40 });
  });

  it("checks the model on the newest parcels it never saw: the riskiest fifth returns far more often than average", () => {
    // Pincode 800001 returns about 80% of the time all month; the other pincodes about 10%.
    const parcels = many(600, (i) => {
      const risky = i % 4 === 0;
      const returned = risky ? i % 5 !== 0 : i % 10 === 1;
      return parcel(risky ? "800001" : `20000${i % 6}`, returned, "cod", 1 + Math.floor(i / 25));
    });
    const result = backtest(parcels);
    expect(result.enough).toBe(true);
    if (!result.enough) return;
    expect(result.trainParcels + result.testParcels).toBe(600);
    expect(result.topGroupRate).toBeGreaterThan(result.baseRate);
    expect(result.lift).toBeGreaterThan(1.5);
    expect(result.bottomGroupRate).toBeLessThan(result.baseRate);
  });
});
