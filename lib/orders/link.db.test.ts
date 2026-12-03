// Parcels tied to Shopify orders by tracking number, against the real database: orders come in through the real importer carrying their AWBs, parcels
// whose own order reference is meaningless still find their order, a later file without the column can't wipe the numbers, and brands stay apart.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ordersCsv } from "@/lib/connections/shopify";
import { db } from "@/lib/db";
import { shipmentList } from "@/lib/metrics/operations";
import { windowOf } from "@/lib/metrics/period";
import { createTenant, importFile, type Tenant } from "@/tests/db/harness";
import { linkParcelsToOrders } from "./link";

type Order = Parameters<typeof ordersCsv>[0][number];
const money = (amount: string) => ({ shopMoney: { amount } });
const order = (n: number, tracking: string[] | undefined): Order => ({
  id: `gid://shopify/Order/${7000 + n}`,
  name: `#${7000 + n}`,
  createdAt: "2026-11-10T05:00:00Z",
  updatedAt: "2026-11-10T06:00:00Z",
  cancelledAt: null,
  displayFinancialStatus: "PAID",
  displayFulfillmentStatus: "FULFILLED",
  currencyCode: "INR",
  email: `buyer${n}@example.com`,
  phone: null,
  sourceName: "web",
  paymentGatewayNames: ["Cash on Delivery (COD)"],
  discountCodes: [],
  subtotalPriceSet: money("1000.00"),
  totalShippingPriceSet: money("0.00"),
  totalTaxSet: money("0.00"),
  totalPriceSet: money("1000.00"),
  totalDiscountsSet: money("0.00"),
  totalRefundedSet: money("0.00"),
  shippingAddress: { name: "Asha Rao", city: "Pune", province: "Maharashtra", zip: "411001", phone: null },
  billingAddress: { name: "Asha Rao" },
  transactions: [],
  ...(tracking ? { fulfillments: [{ trackingInfo: tracking.map((number) => ({ number })) }] } : {}),
  lineItems: { pageInfo: { hasNextPage: false }, nodes: [{ name: "Gel pen", sku: "PEN-1", quantity: 1, originalUnitPriceSet: money("1000.00"), totalDiscountSet: money("0.00") }] },
});

let a: Tenant, b: Tenant;
const w = windowOf({ from: "2026-11-01", to: "2026-11-30" }, "Asia/Kolkata");

async function parcel(t: Tenant, awb: string, orderRef: string) {
  await db.shipment.create({ data: { businessId: t.businessId, awb, courier: "Xpressbees_FWD_AIR_REG", status: "delivered", orderRef, shippedAt: new Date("2026-11-11T06:00:00Z"), deliveredAt: new Date("2026-11-14T06:00:00Z") } });
}
const csvOf = (orders: Order[]) => ordersCsv(orders).csv;

beforeAll(async () => {
  a = await createTenant("link-a");
  b = await createTenant("link-b");
});
afterAll(async () => {
  await a.dispose();
  await b.dispose();
});

describe("connector CSV", () => {
  it("writes each order's AWBs once, on its first row, space separated", () => {
    const rows = csvOf([order(1, ["AWB100", " AWB101 ", "AWB100"])]).split("\r\n");
    expect(rows[0]).toContain("Tracking Numbers");
    expect(rows[1]).toContain("AWB100 AWB101");
    expect(rows[1].match(/AWB100/g)).toHaveLength(1);
  });
});

describe("linking parcels to orders by tracking number", () => {
  it("stores the numbers the importer reads, and ties parcels whose own order reference means nothing", async () => {
    await importFile(a, { source: "shopify", reportType: "orders", fileName: "orders.csv", content: csvOf([order(1, ["AWB100"]), order(2, ["AWB200", "AWB201"]), order(3, undefined)]), strategy: "update_existing" });
    expect((await db.order.findFirstOrThrow({ where: { businessId: a.businessId, orderNumber: "#7002" } })).trackingNumbers).toBe("AWB200 AWB201");
    expect((await db.order.findFirstOrThrow({ where: { businessId: a.businessId, orderNumber: "#7003" } })).trackingNumbers).toBeNull();

    await parcel(a, "AWB100", "170609062026_111");
    await parcel(a, "AWB201", "170609062026_222");
    await parcel(a, "AWB999", "170609062026_333");
    expect(await linkParcelsToOrders(db, a.businessId)).toBe(2);
    const rows = await shipmentList(a.businessId, w, { limit: 10 });
    const matched = Object.fromEntries(rows.map((r) => [r.awb, r.matched]));
    expect(matched).toEqual({ AWB100: true, AWB201: true, AWB999: false });
  });

  it("never wipes the numbers when a later file has no tracking column, and leaves the report's own reference alone", async () => {
    const withoutColumn = csvOf([order(1, undefined)]);
    await importFile(a, { source: "shopify", reportType: "orders", fileName: "again.csv", content: withoutColumn, strategy: "update_existing" });
    expect((await db.order.findFirstOrThrow({ where: { businessId: a.businessId, orderNumber: "#7001" } })).trackingNumbers).toBe("AWB100");
    expect((await db.shipment.findFirstOrThrow({ where: { businessId: a.businessId, awb: "AWB100" } })).orderRef).toBe("170609062026_111");
  });

  it("is finished by whichever side arrives second: parcels loaded first, orders later", async () => {
    await parcel(b, "AWB500", "opaque-1");
    expect((await db.shipment.findFirstOrThrow({ where: { businessId: b.businessId } })).linkedOrderId).toBeNull();
    await importFile(b, { source: "shopify", reportType: "orders", fileName: "orders.csv", content: csvOf([order(5, ["AWB500"])]), strategy: "update_existing" });
    expect((await db.shipment.findFirstOrThrow({ where: { businessId: b.businessId } })).linkedOrderId).toBe("7005");
  });

  it("never links a parcel to another brand's order", async () => {
    expect((await db.shipment.findFirstOrThrow({ where: { businessId: a.businessId, awb: "AWB999" } })).linkedOrderId).toBeNull();
    expect(await linkParcelsToOrders(db, b.businessId)).toBe(0);
  });
});
