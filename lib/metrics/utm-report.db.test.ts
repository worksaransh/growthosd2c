// The UTM report against real rows: spellings of one tag merge, untagged orders stay as "(not set)", revenue is net revenue (items less refunds), returned
// parcels come out of "kept", and a utm_campaign equal to an ad campaign's name carries that campaign's spend and ROAS.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { utmLabel, utmReport } from "./utm-report";
import { windowOf } from "./period";

const RANGE = { from: "2026-12-01", to: "2026-12-30" };
const W = windowOf(RANGE, "Asia/Kolkata");
let t: Tenant;
let noParcels: Tenant;

async function order(tenant: Tenant, n: string, price: number, last: object | null, extra: object = {}) {
  const o = await db.order.create({
    data: { businessId: tenant.businessId, shopifyOrderId: `sh${n}`, orderNumber: `#${n}`, orderDate: new Date("2026-12-10T06:00:00Z"), financialStatus: "paid", fulfillmentStatus: "fulfilled", currency: "INR", subtotal: price, total: price, refundedTotal: 0, paymentType: "prepaid", ...extra } as never,
  });
  await db.orderItem.create({ data: { orderId: o.id, title: "Pen", quantity: 1, unitPrice: price, total: price } });
  if (last) await db.orderAttribution.create({ data: { businessId: tenant.businessId, shopifyOrderId: `sh${n}`, ready: true, ...last } });
}

beforeAll(async () => {
  t = await createTenant("utm-report");
  noParcels = await createTenant("utm-noparcels");
  await order(t, "1", 1000, { lastSource: "Facebook", lastMedium: "paid-social", lastCampaign: "Spring Sale ", lastContent: "Video A", lastTerm: null });
  await order(t, "2", 500, { lastSource: "facebook", lastMedium: "paid_social", lastCampaign: "spring sale", lastContent: "video a" });
  await order(t, "3", 700, { lastSource: "google", lastMedium: "cpc" });
  await order(t, "4", 300, { lastSource: "google", lastMedium: "cpc" }, { cancelledAt: new Date("2026-12-11T00:00:00Z") });
  await order(t, "5", 200, null);
  await db.shipment.create({ data: { businessId: t.businessId, awb: "A1", courier: "X", status: "rto", paymentType: "prepaid", shippedAt: new Date("2026-12-11T00:00:00Z"), orderRef: "2" } as never });
  await db.shipment.create({ data: { businessId: t.businessId, awb: "A2", courier: "X", status: "delivered", paymentType: "prepaid", shippedAt: new Date("2026-12-11T00:00:00Z"), orderRef: "1" } as never });
  await db.shipment.create({ data: { businessId: t.businessId, awb: "A3", courier: "X", status: "delivered", paymentType: "prepaid", shippedAt: new Date("2026-12-11T00:00:00Z"), orderRef: "3" } as never });
  await db.shipment.create({ data: { businessId: t.businessId, awb: "A4", courier: "X", status: "delivered", paymentType: "prepaid", shippedAt: new Date("2026-12-11T00:00:00Z"), orderRef: "5" } as never });
  const channel = await db.marketingChannel.create({ data: { businessId: t.businessId, name: "meta" } });
  const campaign = await db.campaign.create({ data: { channelId: channel.id, externalCampaignId: "c1", name: "Spring Sale" } });
  await db.adMetric.create({ data: { level: "campaign", campaignId: campaign.id, date: new Date("2026-12-10T00:00:00Z"), spend: 600, conversionValue: null } as never });
  await order(noParcels, "9", 400, { lastSource: "google", lastMedium: "cpc" });
});
afterAll(async () => { await t.dispose(); await noParcels.dispose(); await db.$disconnect(); });

describe("UTM report", () => {
  it("merges spellings, keeps untagged orders as not set, and drops cancelled ones", async () => {
    const r = await utmReport(t.businessId, W, RANGE, "last", "combo");
    expect(r.rows.map((x) => [utmLabel(x, "combo"), x.orders, x.revenue])).toEqual([
      ["facebook / paid_social / spring sale", 2, 1500],
      ["google / cpc / (not set)", 1, 700],
      ["(not set) / (not set) / (not set)", 1, 200],
    ]);
  });
  it("adds up to every order that stood, whichever dimension", async () => {
    for (const d of ["source", "medium", "campaign", "content", "term"] as const) {
      const r = await utmReport(t.businessId, W, RANGE, "last", d);
      expect(r.rows.reduce((s, x) => s + x.orders, 0)).toBe(4);
      expect(r.rows.reduce((s, x) => s + x.revenue, 0)).toBe(2400);
    }
  });
  it("reads utm_content and utm_term", async () => {
    const r = await utmReport(t.businessId, W, RANGE, "last", "content");
    expect(r.rows.find((x) => x.content === "video a")).toMatchObject({ orders: 2, revenue: 1500 });
  });
  it("takes returned orders out of what is kept", async () => {
    const r = await utmReport(t.businessId, W, RANGE, "last", "source");
    expect(r.rows.find((x) => x.source === "facebook")).toMatchObject({ orders: 2, revenue: 1500, keptRevenue: 1000, returnedOrders: 1, keptStatus: "calculated" });
  });
  it("puts a campaign's spend and ROAS on the tag that equals its name, and none elsewhere", async () => {
    const r = await utmReport(t.businessId, W, RANGE, "last", "campaign");
    expect(r.rows.find((x) => x.campaign === "spring sale")).toMatchObject({ spend: 600, roas: 2.5, deliveredRoas: 1.67 });
    expect(r.rows.find((x) => x.campaign === null)?.spend).toBeNull();
    expect(r.spendMatched).toBe(600);
    expect(r.spendTotal).toBe(600);
  });
  it("says kept is missing, not zero, when no courier report was ever imported", async () => {
    const r = await utmReport(noParcels.businessId, W, RANGE, "last", "source");
    expect(r.shipmentsImported).toBe(false);
    expect(r.rows[0]).toMatchObject({ keptRevenue: null, keptStatus: "missing" });
  });
});
