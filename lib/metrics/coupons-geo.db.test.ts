import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { couponSummary, couponTable } from "./coupons";
import { geographyByState, worstPincodes } from "./geography";

let a: Tenant;
const w = { start: new Date("2026-11-01T00:00:00Z"), end: new Date("2026-12-01T00:00:00Z") };
const order = (id: string, extra: Record<string, unknown>) =>
  db.order.create({ data: { businessId: a.businessId, shopifyOrderId: id, orderNumber: `#${id}`, orderDate: new Date("2026-11-10T04:00:00Z"), financialStatus: "paid", fulfillmentStatus: "fulfilled", currency: "INR", subtotal: 1000, total: 900, discountTotal: 100, ...extra } });

beforeAll(async () => {
  a = await createTenant("coupons-geo");
  await order("1", { discountCodes: "SAVE10", shippingState: "Delhi" });
  await order("2", { discountCodes: "SAVE10, SPIN10", shippingState: "Delhi" });
  await order("3", { discountCodes: null, shippingState: "Kerala", discountTotal: 0, total: 1000 });
  for (let i = 0; i < 5; i++) {
    await db.shipment.create({ data: { businessId: a.businessId, awb: `AWB${i}`, courier: "X", status: i < 2 ? "rto" : "delivered", shippedAt: new Date("2026-11-11T04:00:00Z"), state: "Delhi", pincode: "110001", ndrAttempts: i < 2 ? 2 : 0, paymentType: "cod" } });
  }
});
afterAll(() => a.dispose());

describe("coupons", () => {
  it("counts each code on the orders that name it, splitting an order's discount between its codes", async () => {
    const t = await couponTable(a.businessId, w);
    expect(t.find((r) => r.code === "SAVE10")).toMatchObject({ orders: 2, discount: 150 });
    expect(t.find((r) => r.code === "SPIN10")).toMatchObject({ orders: 1, discount: 50 });
  });
  it("compares orders with and without a code", async () => {
    expect(await couponSummary(a.businessId, w)).toMatchObject({ orders: 3, withCode: 2, discount: 200, aovWith: 900, aovWithout: 1000 });
  });
});

describe("geography", () => {
  it("joins orders and parcels by state", async () => {
    const d = (await geographyByState(a.businessId, w)).find((r) => r.state === "Delhi");
    expect(d).toMatchObject({ orders: 2, parcels: 5, failed: 2, returned: 2, cod: 5 });
  });
  it("ranks pincodes by returns", async () => {
    expect(await worstPincodes(a.businessId, w, 5)).toEqual([expect.objectContaining({ pincode: "110001", parcels: 5, returned: 2 })]);
  });
});
