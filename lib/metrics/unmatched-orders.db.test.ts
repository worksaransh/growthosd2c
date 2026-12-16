// Orders with no parcel, against real orders and parcels: each way the P&L ties a parcel to an order takes the order off the list, a
// look-alike (same amount, same day, other number) does not, and the count is the one the statement calls "no parcel in the report".
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { windowOf } from "./period";
import { profitSummary } from "./profitability";
import { unmatchedOrders } from "./unmatched-orders";

const TZ = "Asia/Kolkata";
let t: Tenant;
beforeAll(async () => { t = await createTenant("unmatched"); });
afterAll(async () => { await t.dispose(); await db.$disconnect(); });

const day = (d: string) => new Date(`${d}T06:00:00Z`);
const order = (n: string, paymentType: string | null, price: number, on: string, extra: object = {}) =>
  db.order.create({ data: { businessId: t.businessId, shopifyOrderId: `sh${n}`, orderNumber: `#${n}`, orderDate: day(on), financialStatus: "paid", fulfillmentStatus: "fulfilled", currency: "INR", subtotal: price, total: price, paymentType, items: { create: { title: "Pen", quantity: 1, unitPrice: price, total: price } }, ...extra } as never });
const parcel = (awb: string, extra: object) => db.shipment.create({ data: { businessId: t.businessId, awb, courier: "X", status: "delivered", shippedAt: day("2026-10-10"), ...extra } as never });

describe("orders with no parcel", () => {
  const range = { from: "2026-10-01", to: "2026-10-31" };
  const w = windowOf(range, TZ);
  const NOW = new Date("2026-10-31T06:00:00Z");

  beforeAll(async () => {
    await order("2001", "cod", 1000, "2026-10-05");                      // tied by order number
    await order("2002", "cod", 1000, "2026-10-05");                      // tied by Shopify id in the report's reference
    await order("2003", "prepaid", 500, "2026-10-06");                   // tied by tracking link
    await order("2004", "cod", 1000, "2026-10-01", { fulfillmentStatus: "unfulfilled" });                       // no parcel: not shipped
    await order("2005", "prepaid", 700, "2026-10-20", { trackingNumbers: "AWB-9 AWB-10" });                   // no parcel: Shopify has tracking
    await order("2006", null, 300, "2026-10-25");                        // no parcel: fulfilled without tracking, payment mode unknown
    await order("2007", "cod", 1000, "2026-10-05", { cancelledAt: day("2026-10-06") });                         // cancelled: not an order that stood
    await order("2008", "cod", 400, "2026-09-20");                       // outside the window
    await parcel("P1", { orderRef: "2001" });
    await parcel("P2", { orderRef: "sh2002" });
    await parcel("P3", { orderRef: "Z-OTHER", linkedOrderId: "sh2003" });
    // Same amount, same day as order 2004, but names an order that isn't there: never matched by look-alike.
    await parcel("P4", { orderRef: "9999", orderValue: 1000, paymentType: "cod" });
  });

  it("lists exactly the orders that stood with no parcel, oldest first, with age, payment mode and value", async () => {
    const r = await unmatchedOrders(t.businessId, w, 500, NOW);
    expect(r.rows.map((x) => x.orderNumber)).toEqual(["#2004", "#2005", "#2006"]);
    expect(r.rows[0]).toMatchObject({ ageDays: 30, paymentMode: "cod", netRevenue: 1000, shipping: "not_shipped" });
    expect(r.rows[1]).toMatchObject({ ageDays: 11, paymentMode: "prepaid", netRevenue: 700, shipping: "tracking_not_in_report", trackingNumbers: "AWB-9 AWB-10" });
    expect(r.rows[2]).toMatchObject({ paymentMode: null, netRevenue: 300, shipping: "fulfilled_no_tracking" });
  });

  it("totals what is listed, by payment mode, and the total is not cut by the row limit", async () => {
    const r = await unmatchedOrders(t.businessId, w, 1, NOW);
    expect(r.rows).toHaveLength(1);
    expect(r.orders).toBe(3);
    expect(r.netRevenue).toBe(2000);
    expect(r.byPayment).toEqual({ cod: { orders: 1, netRevenue: 1000 }, prepaid: { orders: 1, netRevenue: 700 }, unknown: { orders: 1, netRevenue: 300 } });
  });

  it("is the same count the profit statement calls orders with no parcel in the report", async () => {
    const profit = await profitSummary(t.businessId, w, TZ);
    const r = await unmatchedOrders(t.businessId, w, 500, NOW);
    expect(r.orders).toBe(profit.orders - profit.parcelOrders);
  });

  it("is empty for a window with no orders", async () => {
    const r = await unmatchedOrders(t.businessId, windowOf({ from: "2027-01-01", to: "2027-01-31" }, TZ), 500, NOW);
    expect(r).toMatchObject({ orders: 0, netRevenue: 0, rows: [] });
  });
});
