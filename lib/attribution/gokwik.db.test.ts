// GoKwik's order report against the real database: sources read from its utm tags, AWBs added so parcels link, Shopify's own visits never replaced,
// a later empty Shopify journey never wiping the GoKwik source, and brands kept apart.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { applyGokwikOrders, parseGokwikOrders } from "./gokwik";
import { saveJourneys } from "./store";

let a: Tenant, b: Tenant;
const HEADER = "S.no,Shopify Order Name,Utm Source,Utm Medium,Utm Campaign,AWB Number,Customer Name";
const csv = (...lines: string[]) => [HEADER, ...lines].join("\n");

async function order(t: Tenant, n: number) {
  await db.order.create({ data: { businessId: t.businessId, shopifyOrderId: `90${n}`, orderNumber: `#${n}`, orderDate: new Date("2026-11-10T06:00:00Z"), financialStatus: "paid", fulfillmentStatus: "fulfilled", currency: "INR", subtotal: 100, total: 100 } });
}

beforeAll(async () => {
  a = await createTenant("gokwik-a");
  b = await createTenant("gokwik-b");
  for (const n of [1, 2, 3, 4]) await order(a, n);
  await order(b, 1);
  await db.shipment.create({ data: { businessId: a.businessId, awb: "AWB1", courier: "Xpressbees_FWD_AIR_REG", status: "delivered", orderRef: "opaque", shippedAt: new Date("2026-11-11T06:00:00Z") } });
});
afterAll(async () => {
  await a.dispose();
  await b.dispose();
});

describe("parseGokwikOrders", () => {
  it("keeps one row per order, adds the # to a bare name, turns NA and blanks into nothing, and skips rows with no order name", () => {
    const { orders, skipped } = parseGokwikOrders(csv("1,#1,facebook,paid_social,festive,AWB 1,Asha", "2,#1,facebook,paid_social,festive,AWB1,Asha", "3,2,google,NA,,,Ravi", "4,,direct,na,,,X"));
    expect(orders).toEqual([
      { orderName: "#1", utmSource: "facebook", utmMedium: "paid_social", utmCampaign: "festive", utmContent: null, utmTerm: null, awb: "AWB1" },
      { orderName: "#2", utmSource: "google", utmMedium: null, utmCampaign: null, utmContent: null, utmTerm: null, awb: null },
    ]);
    expect(skipped).toBe(1);
  });
});

describe("applyGokwikOrders", () => {
  it("saves each order's source as its last visit, adds the AWB, and links the parcel", async () => {
    const { orders } = parseGokwikOrders(csv("1,#1,facebook,paid_social,festive,AWB1,Asha", "2,#2,google,cpc,brand,,Ravi", "3,#99,direct,na,,,Nobody"));
    const r = await applyGokwikOrders(db, a.businessId, orders);
    expect(r).toMatchObject({ read: 3, matchedOrders: 2, attributed: 2, trackingAdded: 1, notFound: 1, linkedParcels: 1 });
    const rows = await db.orderAttribution.findMany({ where: { businessId: a.businessId }, orderBy: { shopifyOrderId: "asc" } });
    expect(rows.map((x) => [x.shopifyOrderId, x.lastChannel, x.firstChannel])).toEqual([["901", "Meta ads", null], ["902", "Google ads", null]]);
    expect((await db.shipment.findFirstOrThrow({ where: { businessId: a.businessId, awb: "AWB1" } })).linkedOrderId).toBe("901");
  });

  it("changes nothing the second time it reads the same report", async () => {
    const { orders } = parseGokwikOrders(csv("1,#1,facebook,paid_social,festive,AWB1,Asha", "2,#2,google,cpc,brand,,Ravi"));
    expect(await applyGokwikOrders(db, a.businessId, orders)).toMatchObject({ attributed: 0, trackingAdded: 0 });
  });

  it("never replaces a visit Shopify recorded itself", async () => {
    await saveJourneys(db, a.businessId, [{ orderId: "903", ready: true, daysToConversion: 1, first: { source: "google", sourceType: null, utmSource: "google", utmMedium: "organic", campaign: null }, last: { source: "google", sourceType: null, utmSource: "google", utmMedium: "organic", campaign: null } }]);
    const { orders } = parseGokwikOrders(csv("1,#3,facebook,paid_social,x,,A"));
    expect(await applyGokwikOrders(db, a.businessId, orders)).toMatchObject({ attributed: 0 });
    expect((await db.orderAttribution.findFirstOrThrow({ where: { businessId: a.businessId, shopifyOrderId: "903" } })).lastChannel).toBe("Google organic");
  });

  it("is not wiped when Shopify later reports an empty journey for an order GoKwik already attributed", async () => {
    await saveJourneys(db, a.businessId, [{ orderId: "901", ready: true, daysToConversion: null, first: null, last: null }]);
    expect((await db.orderAttribution.findFirstOrThrow({ where: { businessId: a.businessId, shopifyOrderId: "901" } })).lastChannel).toBe("Meta ads");
  });

  it("keeps brands apart", async () => {
    const { orders } = parseGokwikOrders(csv("1,#1,google,cpc,x,,A"));
    await applyGokwikOrders(db, b.businessId, orders);
    expect((await db.orderAttribution.findFirstOrThrow({ where: { businessId: b.businessId, shopifyOrderId: "901" } })).lastChannel).toBe("Google ads");
    expect((await db.orderAttribution.findFirstOrThrow({ where: { businessId: a.businessId, shopifyOrderId: "901" } })).lastChannel).toBe("Meta ads");
  });
});
