// Pushes a sample Shopify export through the real import pipeline into a throwaway business and checks what landed
// against figures computed straight from the generated orders, then checks that rollbacks put things back exactly.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { generateOrders, shopifyCsv, type SampleOrder } from "@/lib/samples/shopify";
import { istDay } from "@/lib/samples/time";
import { createTenant, importFile, rollback, type PipelineResult, type Tenant } from "@/tests/db/harness";

const { orders } = generateOrders();
const csv = shopifyCsv(orders);
const sum = (values: number[]) => Math.round(values.reduce((a, b) => a + b, 0) * 100) / 100;
const FILE = { source: "shopify", reportType: "orders", fileName: "SAMPLE-shopify-orders.csv" } as const;

async function totals(businessId: string) {
  const [row] = await db.$queryRaw<{ orders: number; total: number; discount: number; refunded: number; items: number; units: number; gross: number; cancelled: number }[]>`
    SELECT COUNT(*)::int AS orders,
           COALESCE(SUM(o.total), 0)::float8 AS total,
           COALESCE(SUM(o.discount_total), 0)::float8 AS discount,
           COALESCE(SUM(o.refunded_total), 0)::float8 AS refunded,
           COUNT(*) FILTER (WHERE o.cancelled_at IS NOT NULL)::int AS cancelled,
           (SELECT COUNT(*) FROM order_items i JOIN orders x ON x.id = i.order_id WHERE x.business_id = ${businessId})::int AS items,
           (SELECT COALESCE(SUM(i.quantity), 0) FROM order_items i JOIN orders x ON x.id = i.order_id WHERE x.business_id = ${businessId})::int AS units,
           (SELECT COALESCE(SUM(i.unit_price * i.quantity), 0) FROM order_items i JOIN orders x ON x.id = i.order_id WHERE x.business_id = ${businessId})::float8 AS gross
    FROM orders o WHERE o.business_id = ${businessId}`;
  return row;
}

describe("Shopify orders importer, against the database", () => {
  let tenant: Tenant;
  let first: PipelineResult;

  beforeAll(async () => {
    tenant = await createTenant("shopify-orders");
    first = await importFile(tenant, { ...FILE, content: csv });
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("loads every order and line item, and reports them as created", async () => {
    const lineItems = orders.reduce((n, order) => n + order.lines.length, 0);
    expect(first.summary.validRows).toBe(lineItems);
    expect(first.summary.invalidRows).toBe(0);
    expect(first.summary.imported).toMatchObject({ created: orders.length, updated: 0, skipped: 0 });
    expect(first.summary.imported?.problems).toBeUndefined();

    const t = await totals(tenant.businessId);
    expect(t.orders).toBe(orders.length);
    expect(t.items).toBe(lineItems);
  });

  it("keeps the money exact", async () => {
    const t = await totals(tenant.businessId);
    expect(t.total).toBeCloseTo(sum(orders.map((o) => o.total)), 2);
    expect(t.discount).toBeCloseTo(sum(orders.map((o) => o.discount)), 2);
    expect(t.refunded).toBeCloseTo(sum(orders.map((o) => o.refunded)), 2);
    expect(t.gross).toBeCloseTo(sum(orders.flatMap((o) => o.lines.map((l) => l.unitPrice * l.quantity))), 2);
    expect(t.units).toBe(orders.reduce((n, o) => n + o.lines.reduce((m, l) => m + l.quantity, 0), 0));
    expect(t.cancelled).toBe(orders.filter((o) => o.cancelledAt).length);
  });

  it("stores when, how and where each order was placed", async () => {
    const sample = orders[100];
    const order = await db.order.findFirstOrThrow({ where: { businessId: tenant.businessId, orderNumber: `#${sample.number}` }, include: { items: true, customer: true } });
    expect(order.orderDate.toISOString()).toBe(sample.createdAt.toISOString());
    expect(order.paymentType).toBe(sample.paymentType);
    expect(order.paymentMethod).toBe(sample.paymentMethod);
    expect(order.shippingCity).toBe(sample.customer.city.city);
    expect(order.shippingState).toBe(sample.customer.city.state);
    expect(order.shippingPincode).toBe(String(sample.customer.city.pincode)); // the apostrophe Shopify adds is gone
    expect(order.financialStatus).toBe(sample.financialStatus);
    expect(order.items.map((i) => i.sku).sort()).toEqual(sample.lines.map((l) => l.product.sku).sort());
    expect(order.items.every((i) => i.title && i.title.length > 0)).toBe(true);
    expect(order.customer?.email).toBe(sample.customer.email);
    expect(order.customer?.name).toBe(sample.customer.name);
    expect(order.createdByImportId).toBe(first.importId);
  });

  it("works out each customer's first order", async () => {
    const earliest = new Map<string, Date>();
    for (const order of orders) {
      const known = earliest.get(order.customer.key);
      if (!known || order.createdAt < known) earliest.set(order.customer.key, order.createdAt);
    }
    const rows = await db.customer.findMany({ where: { businessId: tenant.businessId }, select: { shopifyCustomerId: true, firstOrderAt: true } });
    expect(rows).toHaveLength(earliest.size);
    for (const row of rows) expect(row.firstOrderAt?.toISOString()).toBe(earliest.get(row.shopifyCustomerId)!.toISOString());
  });

  it("records the import's date range and marks Shopify as having data", async () => {
    const row = await db.import.findUniqueOrThrow({ where: { id: first.importId }, include: { dataSource: true } });
    expect(row.status).toBe("complete");
    expect(row.newCount).toBe(orders.length);
    expect(row.dateRangeStart?.toISOString().slice(0, 10)).toBe(istDay(orders[0].createdAt));
    expect(row.dateRangeEnd?.toISOString().slice(0, 10)).toBe(istDay(orders[orders.length - 1].createdAt));
    expect(row.dataSource.lastImportAt).not.toBeNull();
  });

  describe("importing again", () => {
    // The same orders with some changed: the first 40 cancelled, the next 40 refunded, as a later export would show.
    const changed: SampleOrder[] = orders.map((order, i) =>
      i < 40
        ? { ...order, cancelledAt: new Date(order.createdAt.getTime() + 3_600_000), financialStatus: "voided" as const, refunded: 0 }
        : i < 80
          ? { ...order, financialStatus: "refunded" as const, refunded: order.total }
          : order,
    );
    let second: PipelineResult;
    let before: Awaited<ReturnType<typeof totals>>;

    it("skip_existing leaves every order alone", async () => {
      before = await totals(tenant.businessId);
      const skipped = await importFile(tenant, { ...FILE, fileName: "SAMPLE-skip.csv", content: shopifyCsv(changed), strategy: "skip_existing" });
      expect(skipped.summary.imported).toMatchObject({ created: 0, updated: 0, skipped: orders.length });
      expect(await totals(tenant.businessId)).toEqual(before);
    });

    it("update_existing changes the orders that differ, in place, without duplicates", async () => {
      second = await importFile(tenant, { ...FILE, fileName: "SAMPLE-changed.csv", content: shopifyCsv(changed), strategy: "update_existing" });
      expect(second.summary.imported).toMatchObject({ created: 0, updated: orders.length });
      const after = await totals(tenant.businessId);
      expect(after.orders).toBe(before.orders);
      expect(after.items).toBe(before.items);
      expect(after.cancelled).toBe(before.cancelled + changed.filter((o, i) => i < 40 && !orders[i].cancelledAt).length);
      expect(after.refunded).toBeCloseTo(sum(changed.map((o) => o.refunded)), 2);
    });

    it("rolling that import back puts every changed order exactly as it was", async () => {
      await rollback(tenant, second.importId);
      const restored = await totals(tenant.businessId);
      expect(restored).toEqual(before);
      const sample = await db.order.findFirstOrThrow({ where: { businessId: tenant.businessId, orderNumber: `#${orders[10].number}` }, include: { items: true } });
      expect(sample.cancelledAt?.toISOString() ?? null).toBe(orders[10].cancelledAt?.toISOString() ?? null);
      expect(sample.items).toHaveLength(orders[10].lines.length);
      expect(await db.importEffect.count({ where: { importId: second.importId } })).toBe(0);
    });
  });

  it("rolling the first import back removes every order, item and customer it created", async () => {
    await rollback(tenant, first.importId);
    expect(await db.order.count({ where: { businessId: tenant.businessId } })).toBe(0);
    expect(await db.orderItem.count({ where: { order: { businessId: tenant.businessId } } })).toBe(0);
    expect(await db.customer.count({ where: { businessId: tenant.businessId } })).toBe(0);
    expect(await db.importEffect.count({ where: { importId: first.importId } })).toBe(0);
    expect((await db.import.findUniqueOrThrow({ where: { id: first.importId } })).status).toBe("rolled_back");
    const source = await db.dataSource.findFirstOrThrow({ where: { businessId: tenant.businessId, type: "shopify" } });
    // Later imports (the skipped and the rolled-back ones) loaded nothing that is still there, but they did complete.
    expect(source).toBeTruthy();
  });
});
