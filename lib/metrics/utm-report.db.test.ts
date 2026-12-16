import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { ordersByUtm, utmLabel } from "./utm-report";

describe("orders and revenue by utm", () => {
  let t: Tenant;
  const w = { start: new Date("2026-12-01T00:00:00Z"), end: new Date("2026-12-31T00:00:00Z") };
  beforeAll(async () => {
    t = await createTenant("utm-report");
    const order = (id: string, total: number, extra: object = {}) =>
      db.order.create({ data: { businessId: t.businessId, shopifyOrderId: id, orderNumber: id, orderDate: new Date("2026-12-10T10:00:00Z"), total, subtotal: total, refundedTotal: 0, financialStatus: "paid", fulfillmentStatus: "unfulfilled", currency: "INR", ...extra } as never });
    await order("1", 1000);
    await order("2", 500);
    await order("3", 700);
    await order("4", 300, { cancelledAt: new Date("2026-12-11T00:00:00Z") });
    await order("5", 200);
    const a = (id: string, last: object) => db.orderAttribution.create({ data: { businessId: t.businessId, shopifyOrderId: id, ready: true, ...last } });
    await a("1", { lastSource: "Facebook", lastMedium: "paid-social", lastCampaign: "Spring Sale " });
    await a("2", { lastSource: "facebook", lastMedium: "paid_social", lastCampaign: "spring sale" });
    await a("3", { lastSource: "google", lastMedium: "cpc", lastCampaign: null });
    await a("4", { lastSource: "google", lastMedium: "cpc" });
  });
  afterAll(async () => t?.dispose());

  it("merges the same tag written two ways and keeps untagged orders as not set", async () => {
    const rows = await ordersByUtm(t.businessId, w, "last", "combo");
    expect(rows.map((r) => [utmLabel(r, "combo"), r.orders, r.revenue])).toEqual([
      ["facebook / paid_social / spring sale", 2, 1500],
      ["google / cpc / (not set)", 1, 700],
      ["(not set) / (not set) / (not set)", 1, 200],
    ]);
  });
  it("adds up to every order that stood, whichever dimension", async () => {
    for (const d of ["source", "medium", "campaign"] as const) {
      const rows = await ordersByUtm(t.businessId, w, "last", d);
      expect(rows.reduce((s, r) => s + r.orders, 0)).toBe(4);
      expect(rows.reduce((s, r) => s + r.revenue, 0)).toBe(2400);
    }
  });
});
