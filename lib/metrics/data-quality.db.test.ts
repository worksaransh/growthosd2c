// Loads the sample orders, parcels and payments through the real pipeline, checks every data-quality check against what the generated
// records say (the clean sample passes the checks that should pass, and is flagged where the sample is thin), then breaks the data on
// purpose, one thing at a time, and checks each check finds exactly that.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { setCost } from "@/lib/costs/service";
import { generatePayu, transactionsCsv } from "@/lib/samples/payu";
import { generateShipments, prozoCsv } from "@/lib/samples/prozo";
import { generateOrders, shopifyCsv } from "@/lib/samples/shopify";
import { istDay } from "@/lib/samples/time";
import { createTenant, importFile, type Tenant } from "@/tests/db/harness";
import { importQuality, qualityChecks, type QualityCheck } from "./data-quality";

const TZ = "Asia/Kolkata";
const { orders } = generateOrders();
const { shipments } = generateShipments(orders);
const { transactions } = generatePayu(orders);
const refOf = (ref: string) => ref.replace(/^#+/, "").trim().toLowerCase();

const stood = orders.filter((order) => !order.cancelledAt);
const numbers = new Set(orders.map((order) => String(order.number)));
const successes = transactions.filter((txn) => txn.status === "success");
const delivered = shipments.filter((parcel) => parcel.status === "delivered");

const byKey = (checks: QualityCheck[]) => new Map(checks.map((check) => [check.key, check]));

describe("data quality, against the database", () => {
  let tenant: Tenant;
  const run = async () => byKey(await qualityChecks(tenant.businessId, TZ));

  beforeAll(async () => {
    tenant = await createTenant("data-quality");
    await importFile(tenant, { source: "shopify", reportType: "orders", fileName: "SAMPLE-shopify-orders.csv", content: shopifyCsv(orders) });
    await importFile(tenant, { source: "prozo", reportType: "shipments", fileName: "SAMPLE-prozo-shipments.csv", content: prozoCsv(shipments) });
    await importFile(tenant, { source: "payu", reportType: "transactions", fileName: "SAMPLE-payu-transactions.csv", content: transactionsCsv(transactions) });
  }, 300_000);
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("passes the checks the clean sample should pass, with what it looked at", async () => {
    const c = await run();
    const lines = stood.reduce((sum, order) => sum + order.lines.length, 0);
    expect(c.get("lines_without_sku")).toMatchObject({ count: 0, of: lines, area: "Orders" });
    expect(c.get("orders_without_buyer")).toMatchObject({ count: 0, of: stood.length });
    expect(c.get("orders_without_state")).toMatchObject({ count: 0, of: stood.length });
    expect(c.get("orders_payment_unknown")).toMatchObject({ count: 0, of: stood.length });
    expect(c.get("orders_zero_value")).toMatchObject({ count: 0, of: orders.length });
    expect(c.get("duplicate_order_numbers")).toMatchObject({ count: 0 });
    expect(c.get("parcels_no_order_ref")).toMatchObject({ count: 0, of: shipments.length });
    expect(c.get("parcels_no_charge")).toMatchObject({ count: 0, of: shipments.filter((parcel) => parcel.status !== "cancelled").length });
    expect(c.get("delivered_without_date")).toMatchObject({ count: 0, of: delivered.length });
    expect(c.get("parcels_unmatched")).toMatchObject({ count: shipments.filter((parcel) => !numbers.has(refOf(parcel.orderRef))).length, of: shipments.length });
    expect(c.get("success_no_fee")).toMatchObject({ count: successes.filter((txn) => txn.fee === null).length, of: successes.length });
    expect(c.get("payments_unmatched")).toMatchObject({ count: successes.filter((txn) => txn.orderNumber === null).length, of: successes.length });
    for (const key of ["orders_gaps", "shipments_gaps", "payments_gaps"]) expect(c.get(key), key).toMatchObject({ count: 0, area: "Reports" });
    expect(c.has("ads_gaps"), "no ad report is imported, so there is nothing to check").toBe(false);
  });

  it("says a payment pending for over a week is stale, counting only those", async () => {
    const pending = transactions.filter((txn) => txn.status === "pending");
    const c = await run();
    const stale = c.get("payments_stale_pending")!;
    expect(stale.of).toBe(pending.length);
    expect(stale.count).toBe(pending.filter((txn) => Date.now() - txn.at.getTime() > 7 * 86_400_000).length);
  });

  it("flags every SKU that sold as having no product cost until costs are set, then only the rest", async () => {
    const skus = new Set(stood.flatMap((order) => order.lines.map((line) => line.product.sku)));
    let c = await run();
    expect(c.get("skus_without_cost")).toMatchObject({ count: skus.size, of: skus.size, area: "Costs" });
    expect(c.get("skus_without_cost")!.examples).toHaveLength(5);
    expect(c.get("expenses_entered")).toMatchObject({ count: 1, of: 1 });

    const actor = { id: tenant.userId, businessId: tenant.businessId, permissions: ["manage.costs" as const] };
    const some = [...skus].slice(0, 4);
    for (const sku of some) await setCost(actor, { costType: "cogs", scope: "sku", scopeRef: sku, amountType: "fixed", value: "10", effectiveFrom: "2000-01-01" });
    await db.expense.create({ data: { businessId: tenant.businessId, category: "Rent", amount: 1000, date: new Date("2026-08-01T00:00:00Z"), isFixed: true } });
    c = await run();
    expect(c.get("skus_without_cost")).toMatchObject({ count: skus.size - 4, of: skus.size });
    expect(c.get("expenses_entered")).toMatchObject({ count: 0, of: 1 });
    expect(c.get("skus_without_cost")!.examples.every((sku) => !some.includes(sku))).toBe(true);
  });

  describe("data broken on purpose, one thing at a time", () => {
    it("lines with no SKU, orders with no buyer, no state, an unknown payment method, a zero total and a repeated number", async () => {
      const targets = stood.slice(0, 12).map((order) => String(order.number));
      const rows = await db.order.findMany({ where: { businessId: tenant.businessId, orderNumber: { in: [...targets, ...targets.map((n) => `#${n}`)] } }, select: { id: true, orderNumber: true } });
      expect(rows).toHaveLength(12);
      const ids = rows.map((row) => row.id);
      const [{ n: skuless }] = await db.$queryRaw<{ n: number }[]>`SELECT COUNT(*)::int AS n FROM order_items WHERE order_id = ANY(${ids.slice(0, 3)}::text[])`;
      await db.$executeRaw`UPDATE order_items SET sku = NULL WHERE order_id = ANY(${ids.slice(0, 3)}::text[])`;
      await db.order.updateMany({ where: { id: { in: ids.slice(3, 8) } }, data: { customerId: null } });
      await db.order.updateMany({ where: { id: { in: ids.slice(0, 4) } }, data: { shippingState: "  " } });
      await db.order.updateMany({ where: { id: { in: ids.slice(4, 7) } }, data: { paymentType: "unknown" } });
      await db.order.updateMany({ where: { id: { in: ids.slice(7, 9) } }, data: { total: 0 } });
      const copy = await db.order.findFirstOrThrow({ where: { id: ids[9] } });
      const { id: _id, ...rest } = copy;
      void _id;
      await db.order.create({ data: { ...rest, shopifyOrderId: `${copy.shopifyOrderId}-copy` } });

      const c = await run();
      expect(c.get("lines_without_sku")).toMatchObject({ count: skuless });
      expect(skuless).toBeGreaterThanOrEqual(3);
      expect(c.get("lines_without_sku")!.examples.length).toBeGreaterThan(0);
      expect(c.get("orders_without_buyer")!.count).toBe(5);
      expect(c.get("orders_without_state")!.count).toBe(4);
      expect(c.get("orders_payment_unknown")!.count).toBe(3);
      expect(c.get("orders_zero_value")!.count).toBe(2);
      expect(c.get("duplicate_order_numbers")).toMatchObject({ count: 1, examples: [copy.orderNumber] });
      for (const key of ["lines_without_sku", "orders_without_buyer", "orders_without_state", "orders_payment_unknown", "orders_zero_value", "duplicate_order_numbers"]) {
        expect(c.get(key)!.why.length, key).toBeGreaterThan(20);
        expect(c.get(key)!.fix.length, key).toBeGreaterThan(10);
      }
    });

    it("parcels with no order, no charge or no delivery date, and one for an order that doesn't exist", async () => {
      const mine = await db.shipment.findMany({ where: { businessId: tenant.businessId, status: { not: "cancelled" } }, orderBy: { awb: "asc" }, take: 30, select: { id: true, status: true } });
      const deliveredIds = (await db.shipment.findMany({ where: { businessId: tenant.businessId, status: "delivered" }, orderBy: { awb: "asc" }, take: 4, select: { id: true } })).map((row) => row.id);
      const before = await run();
      const unmatchedBefore = before.get("parcels_unmatched")!.count;
      const ids = mine.map((row) => row.id).filter((id) => !deliveredIds.includes(id));
      await db.shipment.updateMany({ where: { id: { in: ids.slice(0, 6) } }, data: { orderRef: null } });
      await db.shipment.updateMany({
        where: { id: { in: ids.slice(6, 11) } },
        data: { totalCharges: null, forwardShippingCost: null, codFee: null, rtoCost: null, otherCharges: null },
      });
      await db.shipment.updateMany({ where: { id: { in: deliveredIds } }, data: { deliveredAt: null } });
      await db.shipment.create({ data: { businessId: tenant.businessId, awb: "QUALITY-ORPHAN", orderRef: "8888888", courier: "DTDC", status: "in_transit", shippedAt: new Date("2026-10-20T06:00:00Z"), totalCharges: 70 } });

      const c = await run();
      expect(c.get("parcels_no_order_ref")!.count).toBe(6);
      expect(c.get("parcels_no_charge")!.count).toBe(5);
      expect(c.get("delivered_without_date")!.count).toBe(4);
      // The six with no reference and the orphan can't be tied to an order.
      expect(c.get("parcels_unmatched")!.count).toBe(unmatchedBefore + 6 + 1);
      expect(c.get("parcels_unmatched")!.of).toBe(shipments.length + 1);
    });

    it("successful payments with no fee or no order, and old pending payments", async () => {
      const before = await run();
      const rows = await db.transaction.findMany({ where: { businessId: tenant.businessId, status: "success" }, orderBy: { gatewayTransactionId: "asc" }, take: 20, select: { id: true } });
      await db.transaction.updateMany({ where: { id: { in: rows.slice(0, 8).map((row) => row.id) } }, data: { gatewayFee: null, gatewayTax: null } });
      await db.transaction.create({
        data: { businessId: tenant.businessId, gateway: "payu", gatewayTransactionId: "QUALITY-TXN-1", merchantTxnId: "NOBODY-2", orderRef: "7777777", amount: 500, status: "success", transactedAt: new Date("2026-10-12T06:00:00Z") },
      });
      for (const [i, days] of [[1, 10], [2, 30], [3, 2]] as const) {
        await db.transaction.create({
          data: { businessId: tenant.businessId, gateway: "payu", gatewayTransactionId: `QUALITY-PENDING-${i}`, amount: 100, status: "pending", transactedAt: new Date(Date.now() - days * 86_400_000) },
        });
      }
      const c = await run();
      expect(c.get("success_no_fee")!.count).toBe(before.get("success_no_fee")!.count + 8 + 1);
      expect(c.get("payments_unmatched")!.count).toBe(before.get("payments_unmatched")!.count + 1);
      expect(c.get("payments_stale_pending")!.count).toBe(before.get("payments_stale_pending")!.count + 2);
      expect(c.get("payments_stale_pending")!.of).toBe(before.get("payments_stale_pending")!.of + 3);
    });
  });

  it("finds the days an orders import leaves out between its first and last day", async () => {
    const other = await createTenant("data-quality-gaps");
    try {
      const within = (from: string, to: string) => orders.filter((order) => istDay(order.createdAt) >= from && istDay(order.createdAt) <= to);
      await importFile(other, { source: "shopify", reportType: "orders", fileName: "SAMPLE-shopify-orders-aug.csv", content: shopifyCsv(within("2026-08-03", "2026-08-20")) });
      await importFile(other, { source: "shopify", reportType: "orders", fileName: "SAMPLE-shopify-orders-sep.csv", content: shopifyCsv(within("2026-09-01", "2026-09-10")) });
      const checks = byKey(await qualityChecks(other.businessId, TZ));
      expect(checks.get("orders_gaps")).toMatchObject({ count: 11, of: 39, examples: ["2026-08-21 to 2026-08-31"] });
      expect(checks.get("orders_gaps")!.what).toMatch(/nothing is imported for 2026-08-21 to 2026-08-31/);
      expect(checks.has("parcels_no_order_ref"), "no shipments report, so no shipment checks").toBe(false);
      expect(checks.has("success_no_fee"), "no payments report, so no payment checks").toBe(false);
    } finally {
      await other.dispose();
    }
  });

  it("has nothing to check for a business with no data", async () => {
    const empty = await createTenant("data-quality-empty");
    try {
      expect(await qualityChecks(empty.businessId, TZ)).toEqual([]);
      expect(await importQuality(empty.businessId)).toEqual([]);
    } finally {
      await empty.dispose();
    }
  });

  it("reports what an import found: the rows it rejected and the ones it saw twice, in the importer's words", async () => {
    const other = await createTenant("data-quality-import");
    try {
      const csv = ["AWB,Status,Order ID,Pickup Date", "1000000000001,Delivered,1001,2026-10-01", "1000000000001,Delivered,1001,2026-10-01", "4.03E+17,Delivered,1002,2026-10-02"].join("\r\n");
      await importFile(other, { source: "prozo", reportType: "shipments", fileName: "SAMPLE-prozo-messy.csv", content: csv });
      const [latest] = await importQuality(other.businessId);
      expect(latest).toMatchObject({ fileName: "SAMPLE-prozo-messy.csv", status: "complete", totalRows: 3, rejected: 1, duplicates: 1 });
      expect(latest.issues.length).toBeGreaterThan(0);
      expect(latest.issues.some((issue) => /Excel|scientific|digits|shortened/i.test(issue.message))).toBe(true);
    } finally {
      await other.dispose();
    }
  });
});
