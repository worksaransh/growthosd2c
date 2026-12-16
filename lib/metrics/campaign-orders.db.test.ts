// Campaign payback against real rows: Meta spend per campaign (the same figures the P&L's Meta line adds up, on the period's calendar days, edges
// included), orders by the campaign name in Shopify's UTM, revenue kept once returned orders are out, delivered ROAS, and Meta's own ROAS, which is
// Missing (not zero) where Meta's report carried no purchase value.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { campaignPayback } from "./campaign-orders";
import { adsSummary } from "./marketing";
import { windowOf } from "./period";

const TZ = "Asia/Kolkata";
const RANGE = { from: "2026-10-01", to: "2026-10-31" };
const W = windowOf(RANGE, TZ);
const at = (d: string) => new Date(`${d}T06:00:00Z`);
let t: Tenant;
let t2: Tenant;
beforeAll(async () => { t = await createTenant("campaigns"); t2 = await createTenant("campaigns-noparcels"); });
afterAll(async () => { await t.dispose(); await t2.dispose(); await db.$disconnect(); });

async function meta(tenant: Tenant, rows: { name: string; id: string; days: [string, number, number | null][] }[]) {
  const channel = await db.marketingChannel.create({ data: { businessId: tenant.businessId, name: "meta" } });
  for (const c of rows) {
    const campaign = await db.campaign.create({ data: { channelId: channel.id, externalCampaignId: c.id, name: c.name } });
    for (const [date, spend, value] of c.days) {
      await db.adMetric.create({ data: { level: "campaign", campaignId: campaign.id, date: new Date(`${date}T00:00:00Z`), spend, conversionValue: value } as never });
    }
  }
}
async function order(tenant: Tenant, n: string, paymentType: string, price: number, tag: string | null, extra: object = {}, on = "2026-10-10") {
  await db.order.create({ data: { businessId: tenant.businessId, shopifyOrderId: `sh${n}`, orderNumber: `#${n}`, orderDate: at(on), financialStatus: "paid", fulfillmentStatus: "fulfilled", currency: "INR", subtotal: price, total: price, paymentType, items: { create: { title: "Pen", quantity: 1, unitPrice: price, total: price } }, ...extra } as never });
  await db.orderAttribution.create({ data: { businessId: tenant.businessId, shopifyOrderId: `sh${n}`, ready: true, lastChannel: "Meta ads", lastCampaign: tag } });
}
const parcel = (tenant: Tenant, awb: string, status: "delivered" | "rto", paymentType: string, orderRef: string) =>
  db.shipment.create({ data: { businessId: tenant.businessId, awb, courier: "X", status, paymentType, shippedAt: at("2026-10-11"), orderRef } as never });

describe("campaign payback with delivered revenue", () => {
  beforeAll(async () => {
    await meta(t, [
      // Spring Sale: Oct 30 and Oct 31 (the last day of the period must count), plus Sep 30 and Nov 1 (outside, must not).
      { name: "Spring Sale", id: "c1", days: [["2026-10-30", 1000, 2500], ["2026-10-31", 1000, 2500], ["2026-09-30", 700, 100], ["2026-11-01", 700, 100]] },
      { name: "Brand Reach", id: "c2", days: [["2026-10-05", 500, null]] },
      { name: "Retarget", id: "c3", days: [["2026-10-05", 400, 800], ["2026-10-06", 600, null]] },
    ]);
    await order(t, "3001", "cod", 1000, "spring sale");          // delivered
    await order(t, "3002", "cod", 1000, "  SPRING   Sale ");      // came back
    await order(t, "3003", "prepaid", 600, "Spring Sale");        // no parcel yet: open
    await order(t, "3004", "cod", 800, "adset-xyz");              // tag that is not a campaign name
    await order(t, "3005", "cod", 900, "Spring Sale", { cancelledAt: at("2026-10-11") }); // cancelled: not counted
    await parcel(t, "A1", "delivered", "cod", "3001");
    await parcel(t, "A2", "rto", "cod", "3002");
    // A brand with orders but no courier report at all.
    await meta(t2, [{ name: "Spring Sale", id: "c1", days: [["2026-10-10", 1000, 2000]] }]);
    await order(t2, "4001", "cod", 1000, "Spring Sale");
  });

  it("counts a campaign's spend on the period's calendar days, edges included, and agrees with the P&L's Meta total", async () => {
    const r = await campaignPayback(t.businessId, W, RANGE);
    expect(r.rows.find((x) => x.campaign === "Spring Sale")!.spend).toBe(2000);
    expect(r.spend).toBe(3500);
    expect(r.spend).toBe((await adsSummary(t.businessId, RANGE, ["meta"])).spend);
  });

  it("matches orders by the campaign name in the UTM, ignoring case and spacing, and reports the rest as unmatched", async () => {
    const r = await campaignPayback(t.businessId, W, RANGE);
    const spring = r.rows.find((x) => x.campaign === "Spring Sale")!;
    expect(spring).toMatchObject({ orders: 3, revenue: 2600, costPerOrder: 666.67, roas: 1.3 });
    expect(r.unmatched).toEqual({ orders: 1, revenue: 800 });
    expect(r).toMatchObject({ taggedOrders: 4, matchedOrders: 3, shipmentsImported: true });
  });

  it("takes returned orders out of revenue, estimates the open one at the brand's return rate, and says it is an estimate", async () => {
    const spring = (await campaignPayback(t.businessId, W, RANGE)).rows.find((x) => x.campaign === "Spring Sale")!;
    // delivered 1000 + returned 0 + open 600 × (1 − 0.5): one of the two finished parcels came back
    expect(spring).toMatchObject({ keptRevenue: 1300, returnedOrders: 1, openOrders: 1, deliveredRoas: 0.65, deliveredStatus: "estimated" });
  });

  it("shows a campaign with no tagged order as Missing, not as zero", async () => {
    const brand = (await campaignPayback(t.businessId, W, RANGE)).rows.find((x) => x.campaign === "Brand Reach")!;
    expect(brand).toMatchObject({ orders: 0, deliveredRoas: null, deliveredStatus: "missing", roas: null });
  });

  it("gives Meta's own ROAS only over the spend that carried a value: Actual, Partial, or Missing when none did", async () => {
    const rows = (await campaignPayback(t.businessId, W, RANGE)).rows;
    expect(rows.find((x) => x.campaign === "Spring Sale")).toMatchObject({ platformRoas: 2.5, platformStatus: "actual" });
    expect(rows.find((x) => x.campaign === "Retarget")).toMatchObject({ platformRoas: 2, platformStatus: "partial" });
    expect(rows.find((x) => x.campaign === "Brand Reach")).toMatchObject({ platformRoas: null, platformStatus: "missing" });
  });

  it("without any courier report, keeps the orders and spend but leaves revenue kept and delivered ROAS Missing", async () => {
    const r = await campaignPayback(t2.businessId, W, RANGE);
    expect(r.shipmentsImported).toBe(false);
    expect(r.rows[0]).toMatchObject({ campaign: "Spring Sale", orders: 1, revenue: 1000, keptRevenue: null, deliveredRoas: null, deliveredStatus: "missing", platformRoas: 2 });
  });
});
