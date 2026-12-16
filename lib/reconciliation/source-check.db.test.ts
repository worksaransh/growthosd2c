// Source checks against the real database: the dashboard's side is worked out from imported sample orders and compared with a "Shopify report" built
// independently from the generated orders, so a check verifies only when the importer, the metrics and the comparison all agree with that truth.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { generateOrders, shopifyCsv } from "@/lib/samples/shopify";
import { istDay } from "@/lib/samples/time";
import { createTenant, importFile, type Tenant } from "@/tests/db/harness";
import { checkFor, listChecks, periodCheck, recordShopifyCheck, type CheckActor } from "./source-check";

const TZ = "Asia/Kolkata";
const { orders } = generateOrders();
const FIRST = istDay(orders[0].createdAt);
const LAST = istDay(orders[orders.length - 1].createdAt);
const sum = (values: number[]) => Math.round(values.reduce((a, b) => a + b, 0) * 100) / 100;

/** What Shopify's Sales over time report would say for these days, from the generated orders (cancelled ones included, as Shopify's does). */
function shopifyReport(from: string, to: string) {
  const placed = orders.filter((order) => istDay(order.createdAt) >= from && istDay(order.createdAt) <= to);
  const shipping = sum(placed.map((order) => order.shipping));
  return { orders: placed.length, totalSales: sum(placed.map((order) => order.subtotal + order.shipping)), shippingCharges: shipping, taxes: sum(placed.map((order) => order.taxes)), returns: 0 };
}

describe("source checks, against the database", () => {
  let tenant: Tenant;
  let other: Tenant;
  let owner: CheckActor;

  beforeAll(async () => {
    tenant = await createTenant("source-check");
    other = await createTenant("source-check-other");
    owner = { id: tenant.userId, businessId: tenant.businessId, permissions: ["admin.users"] } as CheckActor;
    await importFile(tenant, { source: "shopify", reportType: "orders", fileName: "SAMPLE-shopify-orders.csv", content: shopifyCsv(orders) });
  });
  afterAll(async () => {
    await tenant?.dispose();
    await other?.dispose();
  });

  it("verifies all four figures when the dashboard agrees with the report, and keeps the result", async () => {
    const { results } = await recordShopifyCheck(owner, { from: FIRST, to: LAST, report: shopifyReport(FIRST, LAST) });
    expect(results.map((r) => [r.metric, r.status, r.difference])).toEqual([
      ["orders", "verified", 0],
      ["sales_before_shipping", "verified", 0],
      ["shipping", "verified", 0],
      ["taxes", "verified", 0],
    ]);
    expect(await db.metricCheck.count({ where: { businessId: tenant.businessId } })).toBe(4);
    const audit = await db.auditLog.findFirstOrThrow({ where: { businessId: tenant.businessId, action: "check.recorded" } });
    expect(audit.afterJson).toMatchObject({ source: "shopify", from: FIRST, to: LAST, verified: 4, mismatched: 0 });

    const [check] = await listChecks(tenant.businessId, TZ);
    expect(check).toMatchObject({ range: { from: FIRST, to: LAST }, current: true, overall: "verified" });
    expect(checkFor(await periodCheck(tenant.businessId, { from: FIRST, to: LAST }, TZ), "orders")).toBe("verified");
  });

  it("says nothing about a different period, even one inside the checked one", async () => {
    expect(await periodCheck(tenant.businessId, { from: FIRST, to: LAST === FIRST ? LAST : "2026-10-30" }, TZ)).toBeNull();
    expect(await periodCheck(tenant.businessId, { from: "2026-01-01", to: "2026-01-31" }, TZ)).toBeNull();
  });

  it("works for a month inside the data as well", async () => {
    const from = "2026-09-01";
    const to = "2026-09-30";
    const { results } = await recordShopifyCheck(owner, { from, to, report: shopifyReport(from, to) });
    expect(results.every((r) => r.status === "verified")).toBe(true);
  });

  it("records a mismatch, with its size and a reason, when the report says something else", async () => {
    const report = shopifyReport("2026-10-01", "2026-10-31");
    const { results } = await recordShopifyCheck(owner, { from: "2026-10-01", to: "2026-10-31", report: { ...report, orders: report.orders + 2, totalSales: report.totalSales + 500 } });
    const [ordersResult, sales, shipping, taxes] = results;
    expect(ordersResult).toMatchObject({ status: "mismatch", difference: -2 });
    expect(ordersResult.note).toMatch(/fewer orders/);
    expect(sales).toMatchObject({ status: "mismatch", difference: -500 });
    expect(shipping.status).toBe("verified");
    expect(taxes.status).toBe("verified");
    const check = (await listChecks(tenant.businessId, TZ)).find((entry) => entry.range.from === "2026-10-01");
    expect(check?.overall).toBe("mismatch");
    expect(checkFor(check ?? null, "orders")).toBe("mismatch");
    expect(checkFor(check ?? null, "shipping")).toBe("verified");
  });

  it("replaces the earlier check of the same period", async () => {
    const before = await db.metricCheck.count({ where: { businessId: tenant.businessId, periodFrom: new Date("2026-10-01T00:00:00Z") } });
    expect(before).toBe(4);
    await recordShopifyCheck(owner, { from: "2026-10-01", to: "2026-10-31", report: shopifyReport("2026-10-01", "2026-10-31") });
    expect(await db.metricCheck.count({ where: { businessId: tenant.businessId, periodFrom: new Date("2026-10-01T00:00:00Z") } })).toBe(4);
    expect((await listChecks(tenant.businessId, TZ)).find((entry) => entry.range.from === "2026-10-01")?.overall).toBe("verified");
  });

  it("stops vouching for a figure when the orders change after the check", async () => {
    const from = "2026-09-01";
    const to = "2026-09-30";
    expect((await periodCheck(tenant.businessId, { from, to }, TZ))?.overall).toBe("verified");
    const one = await db.order.findFirstOrThrow({ where: { businessId: tenant.businessId, orderDate: { gte: new Date("2026-09-10T00:00:00Z"), lt: new Date("2026-09-12T00:00:00Z") } } });
    await db.order.update({ where: { id: one.id }, data: { shippingTotal: { increment: 40 } } });
    const after = await periodCheck(tenant.businessId, { from, to }, TZ);
    expect(after).toMatchObject({ current: false, overall: "stale" });
    expect(checkFor(after, "orders")).toBeNull(); // not "verified" any more
    await db.order.update({ where: { id: one.id }, data: { shippingTotal: one.shippingTotal } });
    expect((await periodCheck(tenant.businessId, { from, to }, TZ))?.overall).toBe("verified"); // back to what was compared
  });

  it("refuses a period the imported orders don't fully cover", async () => {
    await expect(recordShopifyCheck(owner, { from: "2026-05-01", to: "2026-05-31", report: shopifyReport("2026-05-01", "2026-05-31") })).rejects.toThrow(/don't cover the whole period/);
    await expect(recordShopifyCheck(owner, { from: "2026-07-15", to: LAST, report: shopifyReport(FIRST, LAST) })).rejects.toThrow(/nothing imported for/);
  });

  it("refuses a period that hasn't ended, bad dates and bad numbers", async () => {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
    await expect(recordShopifyCheck(owner, { from: FIRST, to: today, report: shopifyReport(FIRST, LAST) })).rejects.toThrow(/period that has ended/);
    await expect(recordShopifyCheck(owner, { from: "nope", to: LAST, report: shopifyReport(FIRST, LAST) })).rejects.toMatchObject({ status: 400 });
    await expect(recordShopifyCheck(owner, { from: LAST, to: FIRST, report: shopifyReport(FIRST, LAST) })).rejects.toMatchObject({ status: 400 });
    await expect(recordShopifyCheck(owner, { from: "2000-01-01", to: "2026-10-01", report: shopifyReport(FIRST, LAST) })).rejects.toThrow(/at most/);
    const good = shopifyReport(FIRST, LAST);
    for (const bad of [{ ...good, orders: 1.5 }, { ...good, orders: -1 }, { ...good, totalSales: "abc" }, { ...good, taxes: null }, { ...good, shippingCharges: -5 }]) {
      await expect(recordShopifyCheck(owner, { from: FIRST, to: LAST, report: bad as never })).rejects.toMatchObject({ status: 400 });
    }
  });

  it("is for Owners and Admins only, and one brand never sees another's checks", async () => {
    const analyst = { ...owner, permissions: ["view.data_quality"] } as unknown as CheckActor;
    await expect(recordShopifyCheck(analyst, { from: FIRST, to: LAST, report: shopifyReport(FIRST, LAST) })).rejects.toMatchObject({ status: 403 });
    expect(await listChecks(other.businessId, TZ)).toEqual([]);
    expect(await periodCheck(other.businessId, { from: FIRST, to: LAST }, TZ)).toBeNull();
  });
});
