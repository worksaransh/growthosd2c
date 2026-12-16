// The product catalog against real rows: products and variants saved sold or not, replaced on a second read, and shown next to what sold and what is in stock.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { catalogRows } from "@/lib/connections/shopify";
import { catalogWithSales } from "@/lib/metrics/catalog";
import { windowOf } from "@/lib/metrics/period";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { saveCatalog } from "./store";

const W = windowOf({ from: "2026-12-01", to: "2026-12-30" }, "Asia/Kolkata");
let t: Tenant;
const node = (id: number, title: string, skus: [string, string][], over: object = {}) => ({
  id: `gid://shopify/Product/${id}`, title, handle: title.toLowerCase(), status: "ACTIVE", productType: "Pens", vendor: "Brand A", featuredImage: null,
  variants: { pageInfo: { hasNextPage: false }, nodes: skus.map(([sku, price], i) => ({ id: `gid://shopify/ProductVariant/${id}${i}`, sku, title: i ? `Blue ${i}` : "Default Title", price, compareAtPrice: null })) }, ...over,
});

beforeAll(async () => {
  t = await createTenant("catalog");
  const o = await db.order.create({ data: { businessId: t.businessId, shopifyOrderId: "1", orderNumber: "#1", orderDate: new Date("2026-12-10T06:00:00Z"), financialStatus: "paid", fulfillmentStatus: "fulfilled", currency: "INR", subtotal: 1000, total: 1000 } as never });
  await db.orderItem.create({ data: { orderId: o.id, sku: "pen-1", title: "Vector", quantity: 2, unitPrice: 500, total: 1000 } });
  await db.stockLevel.create({ data: { businessId: t.businessId, source: "shopify", sku: "PEN-1", skuKey: "pen-1", location: "A", onHand: 9, available: 7, asOfDate: new Date("2026-12-15") } });
});
afterAll(async () => {
  await db.orderItem.deleteMany({ where: { order: { businessId: t.businessId } } });
  await db.variant.deleteMany({ where: { product: { businessId: t.businessId } } });
  await db.product.deleteMany({ where: { businessId: t.businessId } });
  await db.stockLevel.deleteMany({ where: { businessId: t.businessId } });
  await t.dispose(); await db.$disconnect(); });

describe("catalog", () => {
  it("reads Shopify's products into rows, dropping the Default Title", () => {
    const rows = catalogRows([node(1, "Vector", [["PEN-1", "500.00"]])]);
    expect(rows[0]).toMatchObject({ id: "1", title: "Vector", status: "ACTIVE", variants: [{ id: "10", sku: "PEN-1", title: null, price: 500 }] });
  });
  it("saves every product, sold or not, and shows units, value and stock beside it", async () => {
    await saveCatalog(db, t.businessId, catalogRows([node(1, "Vector", [["PEN-1", "500.00"]]), node(2, "Never sold", [["PEN-2", "300.00"], ["PEN-3", "350.00"]])]));
    const rows = await catalogWithSales(t.businessId, W);
    expect(rows.map((r) => [r.title, r.variants, r.units, r.revenue, r.stock])).toEqual([["Vector", 1, 2, 1000, 7], ["Never sold", 2, 0, 0, null]]);
    expect(rows[1]).toMatchObject({ priceFrom: 300, priceTo: 350 });
  });
  it("a second read replaces, it doesn't add, and drops variants Shopify no longer lists", async () => {
    await saveCatalog(db, t.businessId, catalogRows([node(2, "Never sold (renamed)", [["PEN-2", "320.00"]])]));
    expect(await db.product.count({ where: { businessId: t.businessId } })).toBe(2);
    const r = (await catalogWithSales(t.businessId, W)).find((x) => x.id && x.title.includes("renamed"));
    expect(r).toMatchObject({ variants: 1, priceFrom: 320 });
  });
});
