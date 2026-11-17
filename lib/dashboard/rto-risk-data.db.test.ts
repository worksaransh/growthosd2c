// The RTO risk data against the database: only delivered and returned parcels teach the model (an in-transit one has no outcome), a brand never learns from
// another brand's parcels, and only cash-on-delivery orders that stood are scored.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { loadRtoRisk } from "./rto-risk-data";

let seq = 0;
const parcel = (businessId: string, status: "delivered" | "rto" | "in_transit", pincode: string, day: number) =>
  db.shipment.create({
    data: { businessId, awb: `awb-${(seq += 1)}`, courier: "Prozo", status, paymentType: "cod", pincode, state: "Bihar", shippedAt: new Date(Date.UTC(2026, 9, day)) },
  });
const order = (businessId: string, n: number, extra: { cod?: boolean; cancelled?: boolean; pincode?: string } = {}) =>
  db.order.create({
    data: {
      businessId, shopifyOrderId: `rr-${n}`, orderNumber: `#${n}`, orderDate: new Date("2026-10-30T06:00:00Z"), financialStatus: "pending", fulfillmentStatus: "unfulfilled", currency: "INR",
      subtotal: 800, total: 800, paymentType: extra.cod === false ? "prepaid" : "cod", cancelledAt: extra.cancelled ? new Date("2026-10-30T07:00:00Z") : null, shippingPincode: extra.pincode ?? "800001", shippingState: "Bihar",
    },
  });

describe("RTO risk data (database)", () => {
  let a: Tenant;
  let b: Tenant;
  beforeAll(async () => {
    a = await createTenant("rto-a");
    b = await createTenant("rto-b");
    for (let i = 0; i < 6; i += 1) await parcel(a.businessId, i < 4 ? "rto" : "delivered", "800001", 1 + i);
    for (let i = 0; i < 5; i += 1) await parcel(a.businessId, "in_transit", "800001", 10 + i);
    for (let i = 0; i < 50; i += 1) await parcel(b.businessId, "rto", "800001", 1);
    await order(a.businessId, 1);
    await order(a.businessId, 2, { cod: false });
    await order(a.businessId, 3, { cancelled: true });
    await order(a.businessId, 4, { pincode: "123456" });
  });
  afterAll(async () => {
    await a.dispose();
    await b.dispose();
  });

  it("learns only from delivered and returned parcels of the brand itself, and scores only COD orders that stood", async () => {
    const data = await loadRtoRisk(a.businessId, "Asia/Kolkata", "2026-10-31");
    expect(data.parcels).toBe(6);
    expect(data.returned).toBe(4);
    expect(data.ordersScored).toBe(2);
    const known = data.orders.find((row) => row.orderNumber === "#1")!;
    expect(known.score.level).toBe("pincode");
    expect(known.score.parcels).toBe(6);
    expect(known.score.returned).toBe(4);
    // The other brand's 50 returned parcels at the same pincode change nothing here.
    expect(known.score.percent).toBeLessThan(70);
    expect(data.orders.find((row) => row.orderNumber === "#4")!.score.level).toBe("state");
    expect(data.backtest).toEqual({ enough: false, parcels: 6 });
  });
});
