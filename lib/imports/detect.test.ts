import { describe, expect, it } from "vitest";
import { CAMPAIGN_DEF, META_HEADERS, ORDERS_DEF, SHOPIFY_HEADERS, SHOPIFY_ROWS } from "@/tests/fixtures/definitions";
import { detectReport } from "./detect";
import { inferColumns } from "./infer";
import { SOURCES, getSource, isReportTypeOf, reportTypeLabel, slugifyReportType, isValidReportTypeKey } from "./catalog";

const defs = [ORDERS_DEF, CAMPAIGN_DEF];

describe("detectReport", () => {
  it("recognises a Shopify-style orders file", () => {
    const detected = detectReport(inferColumns(SHOPIFY_HEADERS, SHOPIFY_ROWS), defs);
    expect(detected).toMatchObject({ source: "shopify", reportType: "orders" });
    expect(detected!.confidence).toBeGreaterThan(0.7);
  });

  it("recognises a Meta-style campaign file", () => {
    const columns = inferColumns(META_HEADERS, [["2026-09-01", "Summer", "1200.50", "10000", "340"]]);
    expect(detectReport(columns, defs)).toMatchObject({ source: "meta_ads", reportType: "campaign_performance" });
  });

  it("says nothing when the columns match no known report", () => {
    expect(detectReport(inferColumns(["Foo", "Bar", "Baz"], [["1", "2", "3"]]), defs)).toBeNull();
  });

  it("says nothing when there are no definitions yet", () => {
    expect(detectReport(inferColumns(SHOPIFY_HEADERS, SHOPIFY_ROWS), [])).toBeNull();
  });
});

describe("catalog", () => {
  it("offers the report types from the brief for each system", () => {
    expect(getSource("shopify")?.reportTypes.map((t) => t.key)).toEqual(["orders", "products", "customers", "inventory", "refunds"]);
    expect(getSource("meta_ads")?.reportTypes.map((t) => t.key)).toContain("ad_set_performance");
    expect(getSource("google_ads")?.reportTypes.map((t) => t.key)).toContain("search_terms");
    expect(getSource("payu")?.reportTypes.map((t) => t.key)).toContain("settlement");
    expect(SOURCES.map((s) => s.key)).toEqual(["shopify", "meta_ads", "google_ads", "prozo", "shiprocket", "delhivery", "payu", "custom"]);
  });

  it("validates report types per source, and accepts any slug for custom sources", () => {
    expect(isReportTypeOf("shopify", "orders")).toBe(true);
    expect(isReportTypeOf("shopify", "ad_performance")).toBe(false);
    expect(isReportTypeOf("custom", "courier_invoice")).toBe(true);
    expect(isReportTypeOf("custom", "Not A Slug!")).toBe(false);
  });

  it("slugifies and labels custom report types", () => {
    expect(slugifyReportType("Stock Count (Sept)")).toBe("stock_count_sept");
    expect(slugifyReportType("  --Weird__name--  ")).toBe("weird_name");
    expect(isValidReportTypeKey(slugifyReportType("Stock Count (Sept)"))).toBe(true);
    expect(reportTypeLabel("custom", "stock_count_sept")).toBe("Stock count sept");
    expect(reportTypeLabel("shopify", "orders")).toBe("Orders");
  });
});
