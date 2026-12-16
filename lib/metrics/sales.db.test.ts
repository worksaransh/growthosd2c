// Loads a sample Shopify export through the real pipeline, then asks the sales metrics for several periods and
// compares every figure with the totals worked out straight from the generated orders.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays } from "@/lib/date-range";
import { generateOrders, salesTruth, shopifyCsv } from "@/lib/samples/shopify";
import { istDay } from "@/lib/samples/time";
import { createTenant, importFile, rollback, type Tenant } from "@/tests/db/harness";
import { aov, cancellationRate, codShare, repeatRate, upt } from "./formulas";
import { periodCoverage } from "./kpis";
import { windowOf } from "./period";
import { customerSummary, orderCoverage, orderList, ordersByStatus, salesByDay, salesByPayment, productTotals, salesByProduct, salesByState, salesSummary } from "./sales";

const TZ = "Asia/Kolkata";
const { orders } = generateOrders();
const FIRST = istDay(orders[0].createdAt);
const LAST = istDay(orders[orders.length - 1].createdAt);

const PERIODS = [
  ["the whole sample", FIRST, LAST],
  ["October", "2026-10-01", "2026-10-31"],
  ["September", "2026-09-01", "2026-09-30"],
  ["a single day", "2026-10-15", "2026-10-15"],
  ["a week", "2026-10-05", "2026-10-11"],
  ["a range that starts before the data does", "2026-06-01", "2026-08-10"],
  ["a range after the data ends", "2026-11-01", "2026-11-30"],
] as const;

describe("sales metrics, against the database", () => {
  let tenant: Tenant;
  beforeAll(async () => {
    tenant = await createTenant("sales-metrics");
    await importFile(tenant, { source: "shopify", reportType: "orders", fileName: "SAMPLE-shopify-orders.csv", content: shopifyCsv(orders) });
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  describe.each(PERIODS)("%s", (_name, from, to) => {
    const truth = salesTruth(orders, from, to);
    const w = windowOf({ from, to }, TZ);

    it("matches the independently computed sales summary", async () => {
      const got = await salesSummary(tenant.businessId, w);
      expect(got.orders).toBe(truth.orders);
      expect(got.cancelledOrders).toBe(truth.cancelledOrders);
      expect(got.netOrders).toBe(truth.netOrders);
      expect(got.gross).toBeCloseTo(truth.gross, 2);
      expect(got.discounts).toBeCloseTo(truth.discounts, 2);
      expect(got.cancellations).toBeCloseTo(truth.cancellations, 2);
      expect(got.refunds).toBeCloseTo(truth.refunds, 2);
      expect(got.netRevenue).toBeCloseTo(truth.netRevenue, 2);
      expect(got.units).toBe(truth.units);
      expect(got.shipping).toBeCloseTo(truth.shipping, 2);
      expect(got.taxes).toBeCloseTo(truth.taxes, 2);
      expect(got.codOrders).toBe(truth.codOrders);
      expect(got.prepaidOrders).toBe(truth.prepaidOrders);
    });

    it("adds up day by day, and each day matches", async () => {
      const days = await salesByDay(tenant.businessId, w, { from, to }, TZ);
      expect(days).toHaveLength(Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1);
      expect(days.reduce((n, d) => n + d.orders, 0)).toBe(truth.orders);
      expect(days.reduce((n, d) => n + d.netRevenue, 0)).toBeCloseTo(truth.netRevenue, 1);
      for (const day of days.filter((_, i) => i % 7 === 0)) {
        const t = salesTruth(orders, day.day, day.day);
        expect(day.orders).toBe(t.orders);
        expect(day.netRevenue).toBeCloseTo(t.netRevenue, 2);
        expect(day.units).toBe(t.units);
      }
    });

    it("splits by payment type and by state without losing or inventing anything", async () => {
      const payment = await salesByPayment(tenant.businessId, w);
      expect(payment.reduce((n, s) => n + s.orders, 0)).toBe(truth.netOrders);
      expect(payment.reduce((n, s) => n + s.netRevenue, 0)).toBeCloseTo(truth.netRevenue, 1);
      expect(payment.find((s) => s.key === "cod")?.orders ?? 0).toBe(truth.codOrders);

      const states = await salesByState(tenant.businessId, w, 100);
      expect(states.reduce((n, s) => n + s.orders, 0)).toBe(truth.netOrders);
      expect(states.reduce((n, s) => n + s.netRevenue, 0)).toBeCloseTo(truth.netRevenue, 1);
    });

    it("splits by product: units and value add up to the orders that stood", async () => {
      const products = await salesByProduct(tenant.businessId, w, 100);
      expect(products.reduce((n, p) => n + p.units, 0)).toBe(truth.units);
      const netOrders = orders.filter((o) => {
        const day = istDay(o.createdAt);
        return day >= from && day <= to && !o.cancelledAt;
      });
      const gross = netOrders.reduce((n, o) => n + o.lines.reduce((m, l) => m + l.unitPrice * l.quantity, 0), 0);
      expect(products.reduce((n, p) => n + p.gross, 0)).toBeCloseTo(gross, 1);
    });

    it("works out what ALL the products add up to, so a top-N list can show real shares", async () => {
      const everything = await salesByProduct(tenant.businessId, w, 100000);
      const totals = await productTotals(tenant.businessId, w);
      expect(totals.units).toBe(everything.reduce((n, p) => n + p.units, 0));
      expect(totals.netOfDiscounts).toBeCloseTo(everything.reduce((n, p) => n + p.netOfDiscounts, 0), 1);
      const top3 = (await salesByProduct(tenant.businessId, w, 3)).reduce((n, p) => n + p.netOfDiscounts, 0);
      if (everything.length > 3) expect(top3).toBeLessThan(totals.netOfDiscounts); // the top three are not the whole
    });

    it("counts the right buyers, new and returning", async () => {
      const got = await customerSummary(tenant.businessId, w);
      expect(got.customers).toBe(truth.customers);
      expect(got.newCustomers).toBe(truth.newCustomers);
      expect(got.returningCustomers).toBe(truth.customers - truth.newCustomers);
      expect(got.anonymousOrders).toBe(0);
    });

    it("counts every order once by status", async () => {
      const statuses = await ordersByStatus(tenant.businessId, w);
      expect(statuses.reduce((n, s) => n + s.orders, 0)).toBe(truth.orders);
      expect(statuses.find((s) => s.key === "cancelled")?.orders ?? 0).toBe(truth.cancelledOrders);
    });
  });

  it("derives the headline ratios from those sums", async () => {
    const truth = salesTruth(orders, "2026-10-01", "2026-10-31");
    const got = await salesSummary(tenant.businessId, windowOf({ from: "2026-10-01", to: "2026-10-31" }, TZ));
    expect(aov(got.netRevenue, got.netOrders)).toBeCloseTo(truth.netRevenue / truth.netOrders, 2);
    expect(upt(got.units, got.netOrders)).toBeCloseTo(truth.units / truth.netOrders, 6);
    expect(cancellationRate(got.cancelledOrders, got.orders)).toBeCloseTo(truth.cancelledOrders / truth.orders, 6);
    expect(codShare(got.codOrders, got.netOrders)).toBeCloseTo(truth.codOrders / truth.netOrders, 6);
    const customers = await customerSummary(tenant.businessId, windowOf({ from: "2026-10-01", to: "2026-10-31" }, TZ));
    expect(repeatRate(customers.repeatCustomers, customers.customers)).toBeGreaterThan(0);
    expect(repeatRate(customers.repeatCustomers, customers.customers)).toBeLessThanOrEqual(1);
  });

  it("knows which days it has orders for", async () => {
    expect(await orderCoverage(tenant.businessId, TZ)).toEqual({ from: FIRST, to: LAST, gaps: [] });
  });

  it("lists orders newest first, and keeps buyers' names to those allowed to see them", async () => {
    const w = windowOf({ from: "2026-10-30", to: "2026-10-31" }, TZ);
    const withNames = await orderList(tenant.businessId, w, { limit: 5, personal: true });
    expect(withNames).toHaveLength(5);
    expect(withNames[0].placedAt.getTime()).toBeGreaterThanOrEqual(withNames[1].placedAt.getTime());
    expect(withNames[0].customer).toBeTruthy();
    expect(withNames[0].email).toContain("@example.com");

    const anonymous = await orderList(tenant.businessId, w, { limit: 5, personal: false });
    expect(anonymous.every((order) => order.customer === null && order.email === null)).toBe(true);

    const everything = await orderList(tenant.businessId, windowOf({ from: FIRST, to: LAST }, TZ), { limit: 100_000, personal: false });
    expect(everything).toHaveLength(orders.length);
    expect(everything.reduce((n, o) => n + o.netRevenue, 0)).toBeCloseTo(salesTruth(orders, FIRST, LAST).netRevenue, 1);
  });

  it("shows no orders, and no errors, for a period with none", async () => {
    const w = windowOf({ from: "2020-01-01", to: "2020-01-31" }, TZ);
    const got = await salesSummary(tenant.businessId, w);
    expect(got).toMatchObject({ orders: 0, netOrders: 0, gross: 0, netRevenue: 0, units: 0 });
    expect(aov(got.netRevenue, got.netOrders)).toBeNull();
    expect(await salesByProduct(tenant.businessId, w)).toEqual([]);
  });
});

// Figures worked out by hand, not by the rule under test: the refund Shopify prints includes shipping, so it must not
// take net revenue below what the items were worth.
describe("refunds that include shipping", () => {
  let tenant: Tenant;
  const template = orders[0];
  const line = (quantity: number, unitPrice: number) => ({ product: template.lines[0].product, quantity, unitPrice, discount: 0 });
  const order = (number: number, fields: Partial<(typeof orders)[number]>) => ({
    ...template,
    number,
    id: `refund-cap-${number}`,
    createdAt: new Date("2026-12-01T05:00:00Z"), // 10:30 in India, the 1st
    discountCode: null,
    discount: 0,
    paymentType: "prepaid" as const,
    paymentMethod: "razorpay",
    cancelledAt: null,
    fulfillmentStatus: "fulfilled" as const,
    ...fields,
  });

  beforeAll(async () => {
    tenant = await createTenant("refund-cap");
    const hand = [
      // ₹400 of items + ₹50 shipping, all ₹450 refunded: the shipping was never in revenue, so net is 0, not −50.
      order(9001, { lines: [line(4, 100)], subtotal: 400, shipping: 50, taxes: 0, total: 450, financialStatus: "refunded", refunded: 450 }),
      // ₹1,000 of items, ₹100 off, ₹250 refunded (items only): net 650.
      order(9002, { lines: [line(10, 100)], discount: 100, discountCode: "FLAT100", subtotal: 900, shipping: 0, taxes: 0, total: 900, financialStatus: "partially_refunded", refunded: 250 }),
      // A cancelled ₹500 order whose refund is on it: out in full once, not twice.
      order(9003, { lines: [line(5, 100)], subtotal: 500, shipping: 0, taxes: 0, total: 500, financialStatus: "refunded", refunded: 500, cancelledAt: new Date("2026-12-01T07:00:00Z") }),
    ];
    await importFile(tenant, { source: "shopify", reportType: "orders", fileName: "hand-built-orders.csv", content: shopifyCsv(hand) });
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("counts a refund only up to what the items were worth", async () => {
    const got = await salesSummary(tenant.businessId, windowOf({ from: "2026-12-01", to: "2026-12-01" }, TZ));
    expect(got.orders).toBe(3);
    expect(got.gross).toBeCloseTo(1900, 2); //          400 + 1,000 + 500
    expect(got.discounts).toBeCloseTo(100, 2);
    expect(got.cancellations).toBeCloseTo(500, 2); //     the cancelled order, in full
    expect(got.refunds).toBeCloseTo(650, 2); //           400 (not 450) + 250; the cancelled order's refund is not counted again
    expect(got.netRevenue).toBeCloseTo(650, 2); //        1,900 − 100 − 500 − 650: never below what the items were worth
  });

  it("gives the same answer order by order, and never a negative net", async () => {
    const list = await orderList(tenant.businessId, windowOf({ from: "2026-12-01", to: "2026-12-01" }, TZ), { limit: 10, personal: false });
    const byNumber = Object.fromEntries(list.map((row) => [row.orderNumber, row]));
    const full = byNumber["#9001"] ?? byNumber["9001"];
    expect(full.refunded).toBeCloseTo(450, 2); //         as Shopify printed it
    expect(full.refundCounted).toBeCloseTo(400, 2); //    what net revenue uses
    expect(full.netRevenue).toBeCloseTo(0, 2);
    expect(list.every((row) => row.netRevenue >= 0)).toBe(true);
    expect(list.reduce((sum, row) => sum + row.netRevenue, 0)).toBeCloseTo(650, 2);
  });
});

describe("gaps between imported files", () => {
  let tenant: Tenant;
  const early = orders.filter((order) => istDay(order.createdAt) <= "2026-09-10");
  const late = orders.filter((order) => istDay(order.createdAt) >= "2026-10-05");
  const earlyLast = istDay(early[early.length - 1].createdAt);
  const lateFirst = istDay(late[0].createdAt);
  let lateImport: string;

  beforeAll(async () => {
    tenant = await createTenant("coverage-gaps");
    await importFile(tenant, { source: "shopify", reportType: "orders", fileName: "SAMPLE-early.csv", content: shopifyCsv(early) });
    lateImport = (await importFile(tenant, { source: "shopify", reportType: "orders", fileName: "SAMPLE-late.csv", content: shopifyCsv(late) })).importId;
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("finds the days no file covered, so the quiet-looking month between them is not called complete", async () => {
    const coverage = await orderCoverage(tenant.businessId, TZ);
    expect(coverage).toEqual({ from: FIRST, to: LAST, gaps: [{ from: addDays(earlyLast, 1), to: addDays(lateFirst, -1) }] });
    expect(periodCoverage({ from: FIRST, to: earlyLast }, coverage)).toBe("complete");
    expect(periodCoverage({ from: addDays(earlyLast, 1), to: addDays(lateFirst, -1) }, coverage)).toBe("none");
    expect(periodCoverage({ from: "2026-09-01", to: "2026-10-31" }, coverage)).toBe("partial");
  });

  it("forgets a file once it is rolled back, with the gap it left", async () => {
    await rollback(tenant, lateImport);
    expect(await orderCoverage(tenant.businessId, TZ)).toEqual({ from: FIRST, to: earlyLast, gaps: [] });
  });
});
