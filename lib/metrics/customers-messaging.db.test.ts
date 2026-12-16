import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { saveDrafts } from "@/lib/drafts/store";
import { messagingBreakdown } from "./messaging";
import { newByChannel, newCustomerTotals } from "./new-customers";
import { draftSummary, lossesSummary } from "./returns-losses";

let a: Tenant;
const w = { start: new Date("2026-11-01T00:00:00Z"), end: new Date("2026-12-01T00:00:00Z") };
let seq = 0;
const order = async (customerId: string | null, date: string, total: number, extra: Record<string, unknown> = {}) => {
  const id = String(++seq);
  await db.order.create({ data: { businessId: a.businessId, shopifyOrderId: id, orderNumber: `#${id}`, customerId, orderDate: new Date(date), financialStatus: "paid", fulfillmentStatus: "fulfilled", currency: "INR", subtotal: total, total, ...extra } });
  return id;
};
const attr = (orderId: string, first: string | null, last: string | null) =>
  db.orderAttribution.create({ data: { businessId: a.businessId, shopifyOrderId: orderId, ready: true, firstChannel: first, lastChannel: last } });

beforeAll(async () => {
  a = await createTenant("cust-msg");
  const c1 = (await db.customer.create({ data: { businessId: a.businessId, shopifyCustomerId: "c1" } })).id;
  const c2 = (await db.customer.create({ data: { businessId: a.businessId, shopifyCustomerId: "c2" } })).id;
  await order(c1, "2026-10-10T04:00:00Z", 500); // before the window: makes c1 returning
  const o2 = await order(c1, "2026-11-05T04:00:00Z", 1000, { paymentType: "cod" });
  const o3 = await order(c2, "2026-11-06T04:00:00Z", 2000);
  await order(c2, "2026-11-20T04:00:00Z", 800); // c2's second order: returning within the window
  await order(null, "2026-11-07T04:00:00Z", 300); // anonymous
  await attr(o2, "WhatsApp", "Kwikengage");
  await attr(o3, "Meta ads", "Meta ads");
  await db.shipment.createMany({ data: [
    { businessId: a.businessId, awb: "R1", courier: "X", status: "rto", shippedAt: new Date("2026-11-08T04:00:00Z"), orderValue: 700, rtoCost: 90 },
    { businessId: a.businessId, awb: "L1", courier: "X", status: "lost", shippedAt: new Date("2026-11-09T04:00:00Z"), orderValue: 400 },
    { businessId: a.businessId, awb: "D1", courier: "X", status: "delivered", shippedAt: new Date("2026-11-09T04:00:00Z"), orderValue: 100 },
  ] });
  await saveDrafts(db, a.businessId, [
    { id: "d1", name: "#D1", status: "OPEN", createdAt: "2026-11-03T00:00:00Z", updatedAt: "2026-11-03T00:00:00Z", completedAt: null, invoiceSentAt: null, subtotal: 900, discount: 0, total: 900, orderId: null, tags: null },
    { id: "d2", name: "#D2", status: "COMPLETED", createdAt: "2026-11-04T00:00:00Z", updatedAt: "2026-11-04T00:00:00Z", completedAt: "2026-11-04T01:00:00Z", invoiceSentAt: null, subtotal: 600, discount: 0, total: 600, orderId: "9", tags: null },
  ]);
});
afterAll(() => a.dispose());

describe("new customers", () => {
  it("separates first-time from returning buyers and counts repeat customers", async () => {
    expect(await newCustomerTotals(a.businessId, w)).toMatchObject({ orders: 4, newOrders: 1, newRevenue: 2000, newCustomers: 1, returningOrders: 2, returningRevenue: 1800, anonymousOrders: 1, customers: 2, repeatCustomers: 2 });
  });
  it("groups by last-visit channel, keeping unattributed orders", async () => {
    const rows = await newByChannel(a.businessId, w);
    expect(rows.find((r) => r.channel === "Meta ads")).toMatchObject({ orders: 1, newCustomers: 1, newRevenue: 2000 });
    expect(rows.find((r) => r.channel === "Not attributed")?.orders).toBe(2);
  });
});

describe("messaging", () => {
  it("counts orders by messaging channel with shares of all and attributed orders", async () => {
    const m = await messagingBreakdown(a.businessId, w);
    const k = m.rows.find((r) => r.channel === "Kwikengage")!;
    expect(k).toMatchObject({ orders: 1, revenue: 1000, codOrders: 1 });
    expect(k.shareOfOrders).toBeCloseTo(0.25);
    expect(k.shareOfAttributed).toBeCloseTo(0.5);
    expect(m.rows.find((r) => r.channel === "WhatsApp")).toMatchObject({ orders: 0, startedHere: 1, closedElsewhere: 1 });
    expect(m.quality).toMatchObject({ orders: 4, attributed: 2 });
  });
});

describe("returns, losses and drafts", () => {
  it("summarises parcels", async () => {
    expect(await lossesSummary(a.businessId, w)).toMatchObject({ parcels: 3, rto: 1, rtoValue: 700, rtoCost: 90, lost: 1, lostValue: 400 });
  });
  it("summarises drafts", async () => {
    expect(await draftSummary(a.businessId, w)).toMatchObject({ drafts: 2, completed: 1, open: 1, openValue: 900 });
  });
});
