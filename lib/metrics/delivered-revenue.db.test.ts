import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { loadDeliveredRevenue } from "./delivered-revenue";
import { windowOf } from "./period";

let t: Tenant;
beforeAll(async () => { t = await createTenant("delivered"); });
afterAll(async () => { await t.dispose(); await db.$disconnect(); });

const day = new Date("2026-10-10T06:00:00Z");
const order = (n: string, paymentType: string, price: number) =>
  db.order.create({ data: { businessId: t.businessId, shopifyOrderId: `sh${n}`, orderNumber: `#${n}`, orderDate: day, financialStatus: "paid", fulfillmentStatus: "fulfilled", currency: "INR", subtotal: price, total: price, paymentType, items: { create: { title: "Pen", quantity: 1, unitPrice: price, total: price } } } as never });
const parcel = (awb: string, status: "delivered" | "rto", paymentType: string, extra: object) =>
  db.shipment.create({ data: { businessId: t.businessId, awb, courier: "X", status, paymentType, shippedAt: day, ...extra } as never });

describe("delivered revenue from real orders and parcels", () => {
  it("ties parcels by order number, by Shopify id and by link, and estimates the rest", async () => {
    await order("1001", "cod", 1000); await order("1002", "cod", 1000); await order("1003", "prepaid", 500); await order("1004", "cod", 1000);
    await parcel("A1", "delivered", "cod", { orderRef: "1001" });          // by order number
    await parcel("A2", "rto", "cod", { orderRef: "sh1002" });              // by Shopify id
    await parcel("A3", "delivered", "prepaid", { linkedOrderId: "sh1003" }); // by tracking link
    const r = await loadDeliveredRevenue(t.businessId, windowOf({ from: "2026-10-01", to: "2026-10-31" }, "Asia/Kolkata"));
    expect(r).not.toBeNull();
    expect(r!.orders).toEqual({ delivered: 2, returned: 1, open: 1 });
    expect(r!.deliveredRevenue).toBe(1500);
    expect(r!.returnedRevenue).toBe(1000);
    expect(r!.openRevenue).toBe(1000);
    expect(r!.estimated).toBe(true);
    // finished COD parcels: 1 of 2 came back, so half of the open COD order is expected to stay
    expect(r!.openKept).toBe(500);
  });
  it("has nothing to say without any shipment file", async () => {
    const other = await createTenant("delivered-none");
    expect(await loadDeliveredRevenue(other.businessId, windowOf({ from: "2026-10-01", to: "2026-10-31" }, "Asia/Kolkata"))).toBeNull();
    await other.dispose();
  });
});
