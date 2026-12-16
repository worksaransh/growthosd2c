// Order sources against the real database: first and last visit by channel, orders Shopify has no journey for, cancelled orders, and brand isolation.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { saveJourneys, type JourneyRow } from "@/lib/attribution/store";
import { db } from "@/lib/db";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { hasOrderSources, ordersBySource, sourceCoverage } from "./order-sources";
import { windowOf } from "./period";

let a: Tenant, b: Tenant;
const w = windowOf({ from: "2026-11-01", to: "2026-11-30" }, "Asia/Kolkata");

async function order(t: Tenant, id: string, total: number, over: { refunded?: number; cancelled?: boolean } = {}) {
  await db.order.create({
    data: { businessId: t.businessId, shopifyOrderId: id, orderNumber: `#${id}`, orderDate: new Date("2026-11-10T06:00:00Z"), financialStatus: "paid", fulfillmentStatus: "fulfilled", currency: "INR", subtotal: total, total, refundedTotal: over.refunded ?? 0, cancelledAt: over.cancelled ? new Date("2026-11-11T06:00:00Z") : null },
  });
}
const visit = (source: string, over: Partial<{ utmSource: string; utmMedium: string; sourceType: string }> = {}) => ({ source, sourceType: over.sourceType ?? null, utmSource: over.utmSource ?? null, utmMedium: over.utmMedium ?? null, campaign: null });
const journey = (orderId: string, first: ReturnType<typeof visit> | null, last: ReturnType<typeof visit> | null, ready = true): JourneyRow => ({ orderId, ready, daysToConversion: 1, first, last });

beforeAll(async () => {
  a = await createTenant("sources-a");
  b = await createTenant("sources-b");
  await order(a, "1", 1000);
  await order(a, "2", 500, { refunded: 100 });
  await order(a, "3", 700);
  await order(a, "4", 999, { cancelled: true });
  await order(a, "5", 300);
  await order(b, "1", 5000);
  await saveJourneys(db, a.businessId, [
    journey("1", visit("instagram", { sourceType: "AD", utmMedium: "paid_social" }), visit("direct")),
    journey("2", visit("google", { utmMedium: "cpc" }), visit("google", { utmMedium: "cpc" })),
    journey("3", visit("direct"), visit("klaviyo")),
    journey("4", visit("direct"), visit("direct")),
    journey("5", visit("direct"), visit("direct"), false),
  ]);
  await saveJourneys(db, b.businessId, [journey("1", visit("direct"), visit("direct"))]);
});
afterAll(async () => {
  await a.dispose();
  await b.dispose();
});

const byChannel = (rows: { channel: string; orders: number; value: number }[]) => Object.fromEntries(rows.map((r) => [r.channel, [r.orders, r.value]]));

describe("order sources", () => {
  it("credits each order to the channel of its first visit, valued net of refunds, leaving out cancelled orders", async () => {
    expect(byChannel(await ordersBySource(a.businessId, w, "first"))).toEqual({ "Meta ads": [1, 1000], "Google ads": [1, 400], Direct: [2, 1000] });
  });
  it("credits each order to its last visit's channel in the last-click view", async () => {
    expect(byChannel(await ordersBySource(a.businessId, w, "last"))).toEqual({ Direct: [2, 1300], "Google ads": [1, 400], Email: [1, 700] });
  });
  it("shows an order Shopify has no journey for as Not attributed instead of dropping it", async () => {
    await order(a, "6", 250);
    expect(byChannel(await ordersBySource(a.businessId, w, "first"))["Not attributed"]).toEqual([1, 250]);
  });
  it("counts only finished attributions as covered", async () => {
    expect(await sourceCoverage(a.businessId, w)).toEqual({ orders: 5, attributed: 3 });
  });
  it("replaces an order's journey when it is read again (attribution fills in late)", async () => {
    await saveJourneys(db, a.businessId, [journey("5", visit("google", { utmMedium: "cpc" }), visit("google", { utmMedium: "cpc" }), true)]);
    expect((await sourceCoverage(a.businessId, w)).attributed).toBe(4);
    expect(await db.orderAttribution.count({ where: { businessId: a.businessId, shopifyOrderId: "5" } })).toBe(1);
  });
  it("shows another brand nothing of this one's, and says so when a brand has none", async () => {
    expect(byChannel(await ordersBySource(b.businessId, w, "first"))).toEqual({ Direct: [1, 5000] });
    expect(await hasOrderSources(a.businessId)).toBe(true);
    const c = await createTenant("sources-c");
    expect(await hasOrderSources(c.businessId)).toBe(false);
    await c.dispose();
  });
});
