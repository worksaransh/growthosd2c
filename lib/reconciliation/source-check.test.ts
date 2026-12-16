import { describe, expect, it } from "vitest";
import { withCheck } from "@/lib/data-status";
import { checkFor, compareFigures, expectedFromReport, type CheckFigures, type PeriodCheck, type ShopifyReport } from "./source-check";

// The real Brand B store, 17 Sep to 13 Nov 2026 (Shopify's own Sales report, and the dashboard's orders for the same days):
const SHOPIFY: ShopifyReport = { orders: 144, totalSales: 107159.2, shippingCharges: 11629, taxes: 16331.25, returns: 0 };
const DASHBOARD: CheckFigures = { orders: 144, sales_before_shipping: 95530.2, shipping: 11629, taxes: 16331.25 };

describe("expectedFromReport", () => {
  it("takes shipping off total sales and puts returns back", () => {
    expect(expectedFromReport(SHOPIFY)).toEqual({ orders: 144, sales_before_shipping: 95530.2, shipping: 11629, taxes: 16331.25 });
    expect(expectedFromReport({ ...SHOPIFY, totalSales: 106529.2, returns: 630 }).sales_before_shipping).toBe(95530.2); // a ₹630 refund took that off total sales
  });

  it("reads a return typed with or without its minus sign the same way", () => {
    expect(expectedFromReport({ ...SHOPIFY, returns: -630 }).sales_before_shipping).toBe(expectedFromReport({ ...SHOPIFY, returns: 630 }).sales_before_shipping);
  });
});

describe("compareFigures", () => {
  it("verifies all four figures when the dashboard and the report agree", () => {
    const results = compareFigures(DASHBOARD, SHOPIFY);
    expect(results.map((r) => [r.metric, r.status, r.difference])).toEqual([
      ["orders", "verified", 0],
      ["sales_before_shipping", "verified", 0],
      ["shipping", "verified", 0],
      ["taxes", "verified", 0],
    ]);
    expect(results.every((r) => r.note === null)).toBe(true);
  });

  it("allows a rupee of rounding on money, and nothing on a count", () => {
    expect(compareFigures({ ...DASHBOARD, shipping: 11629.9 }, SHOPIFY)[2].status).toBe("verified");
    expect(compareFigures({ ...DASHBOARD, shipping: 11630.5 }, SHOPIFY)[2].status).toBe("mismatch");
    expect(compareFigures({ ...DASHBOARD, orders: 145 }, SHOPIFY)[0].status).toBe("mismatch");
  });

  it("reports a mismatch with its size, its direction and what usually causes it", () => {
    const [orders, sales] = compareFigures({ ...DASHBOARD, orders: 143, sales_before_shipping: 95340.2 }, SHOPIFY);
    expect(orders).toMatchObject({ status: "mismatch", difference: -1, dashboard: 143, source: 144 });
    expect(orders.note).toMatch(/fewer orders/);
    expect(sales).toMatchObject({ status: "mismatch", difference: -190 });
    expect(sales.note).toMatch(/fewer sales|missing/);
    const higher = compareFigures({ ...DASHBOARD, orders: 150 }, SHOPIFY)[0];
    expect(higher.note).toMatch(/more orders/);
  });

  it("judges each figure alone", () => {
    const results = compareFigures({ ...DASHBOARD, taxes: 16000 }, SHOPIFY);
    expect(results.map((r) => r.status)).toEqual(["verified", "verified", "verified", "mismatch"]);
  });
});

describe("what a status becomes after a check", () => {
  it("lets a figure read from a report, or worked out from one, become verified or mismatch", () => {
    for (const status of ["actual", "calculated"] as const) {
      expect(withCheck(status, "verified")).toBe("verified");
      expect(withCheck(status, "mismatch")).toBe("mismatch");
      expect(withCheck(status, null)).toBe(status);
    }
  });

  it("never lets an estimated, partial or missing figure be verified, whatever the check says", () => {
    for (const status of ["estimated", "partial", "missing"] as const) {
      expect(withCheck(status, "verified")).toBe(status);
      expect(withCheck(status, "mismatch")).toBe(status);
    }
  });
});

describe("checkFor", () => {
  const check = (over: Partial<PeriodCheck> = {}): PeriodCheck => ({
    range: { from: "2026-09-17", to: "2026-11-13" },
    checkedAt: "2026-11-14T10:00:00.000Z",
    checkedBy: "owner@example.com",
    sourceReport: "Shopify Analytics",
    results: compareFigures({ ...DASHBOARD, taxes: 16000 }, SHOPIFY),
    current: true,
    overall: "mismatch",
    ...over,
  });

  it("gives the status of the figure that was compared", () => {
    expect(checkFor(check(), "orders")).toBe("verified");
    expect(checkFor(check(), "taxes")).toBe("mismatch");
  });

  it("gives nothing when there is no check, or the figures have changed since it was made", () => {
    expect(checkFor(null, "orders")).toBeNull();
    expect(checkFor(check({ current: false, overall: "stale" }), "orders")).toBeNull();
  });
});
