import { parse } from "csv-parse/sync";
import { describe, expect, it } from "vitest";
import { DEFAULT_SAMPLE, SHOPIFY_EXPORT_HEADERS, generateOrders, salesTruth, shopifyCsv } from "./shopify";

describe("sample Shopify orders", () => {
  const { orders, customers } = generateOrders();

  it("are the same every time", () => {
    const again = generateOrders();
    expect(again.orders.length).toBe(orders.length);
    expect(shopifyCsv(again.orders)).toBe(shopifyCsv(orders));
  });

  it("cover ninety days with a believable volume, numbered in time order", () => {
    expect(orders.length).toBeGreaterThan(1000);
    expect(orders.length).toBeLessThan(2500);
    expect(orders[0].number).toBe(1001);
    for (let i = 1; i < orders.length; i++) {
      expect(orders[i].number).toBe(orders[i - 1].number + 1);
      expect(orders[i].createdAt.getTime()).toBeGreaterThanOrEqual(orders[i - 1].createdAt.getTime());
    }
    expect(customers.length).toBeGreaterThan(500);
  });

  it("add up: discounts spread over the lines, totals from subtotal and shipping", () => {
    for (const order of orders) {
      const gross = order.lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
      const lineDiscounts = order.lines.reduce((sum, line) => sum + line.discount, 0);
      expect(Math.abs(lineDiscounts - order.discount)).toBeLessThan(0.011);
      expect(Math.abs(order.subtotal - (gross - order.discount))).toBeLessThan(0.011);
      expect(Math.abs(order.total - (order.subtotal + order.shipping))).toBeLessThan(0.011);
      expect(order.refunded).toBeLessThanOrEqual(order.total + 0.001);
    }
  });

  it("mix cash on delivery and prepaid orders, with some cancellations and refunds", () => {
    const share = (predicate: (o: (typeof orders)[number]) => boolean) => orders.filter(predicate).length / orders.length;
    expect(share((o) => o.paymentType === "cod")).toBeGreaterThan(0.4);
    expect(share((o) => o.paymentType === "cod")).toBeLessThan(0.65);
    expect(share((o) => o.cancelledAt !== null)).toBeGreaterThan(0.01);
    expect(share((o) => o.refunded > 0 && !o.cancelledAt)).toBeGreaterThan(0.005);
  });
});

describe("the sample CSV", () => {
  const { orders } = generateOrders({ ...DEFAULT_SAMPLE, days: 7 });
  const csv = shopifyCsv(orders);
  const rows: string[][] = parse(csv, { relax_column_count: false });

  it("has Shopify's header and one row per line item", () => {
    expect(rows[0]).toEqual([...SHOPIFY_EXPORT_HEADERS]);
    expect(rows.length - 1).toBe(orders.reduce((sum, order) => sum + order.lines.length, 0));
  });

  it("fills an order's own columns on its first row only, and repeats its name on the rest", () => {
    const header = rows[0];
    const col = (name: string) => header.indexOf(name);
    const multi = orders.find((order) => order.lines.length > 1)!;
    const lines = rows.filter((row) => row[col("Name")] === `#${multi.number}`);
    expect(lines).toHaveLength(multi.lines.length);
    expect(lines[0][col("Email")]).toBe(multi.customer.email);
    expect(lines[0][col("Created at")]).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} \+0530$/);
    expect(lines[1][col("Email")]).toBe("");
    expect(lines[1][col("Created at")]).toBe("");
    expect(lines[1][col("Lineitem sku")]).not.toBe("");
  });

  it("writes zip codes the way Shopify does, with a leading apostrophe", () => {
    const header = rows[0];
    expect(rows[1][header.indexOf("Shipping Zip")]).toMatch(/^'\d{6}$/);
  });
});

describe("salesTruth", () => {
  const { orders } = generateOrders();

  it("follows the metric definitions", () => {
    const t = salesTruth(orders, "2026-10-01", "2026-10-31");
    expect(t.orders).toBe(t.netOrders + t.cancelledOrders);
    expect(t.netRevenue).toBeCloseTo(t.gross - t.discounts - t.cancellations - t.refunds, 2);
    expect(t.codOrders + t.prepaidOrders).toBe(t.netOrders);
    expect(t.newCustomers).toBeLessThanOrEqual(t.customers);
    expect(t.gross).toBeGreaterThan(t.netRevenue);
  });

  it("splits cleanly: two halves of a range add up to the whole (except people counted in both)", () => {
    const whole = salesTruth(orders, "2026-09-01", "2026-10-31");
    const a = salesTruth(orders, "2026-09-01", "2026-09-30");
    const b = salesTruth(orders, "2026-10-01", "2026-10-31");
    expect(a.orders + b.orders).toBe(whole.orders);
    expect(a.gross + b.gross).toBeCloseTo(whole.gross, 2);
    expect(a.netRevenue + b.netRevenue).toBeCloseTo(whole.netRevenue, 2);
    expect(a.units + b.units).toBe(whole.units);
  });

  it("counts nothing outside the sample's dates", () => {
    expect(salesTruth(orders, "2025-01-01", "2025-01-31").orders).toBe(0);
  });
});
