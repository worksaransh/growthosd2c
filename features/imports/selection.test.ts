import { describe, expect, it } from "vitest";
import { EMPTY_SELECTION, resolveTarget, selectionQuery, type Selection } from "./selection";

const pick = (overrides: Partial<Selection>): Selection => ({ ...EMPTY_SELECTION, ...overrides });

describe("resolveTarget", () => {
  it("is incomplete until a source is chosen", () => {
    expect(resolveTarget(EMPTY_SELECTION)).toBeNull();
  });

  it("needs a report for a known source, and labels it", () => {
    expect(resolveTarget(pick({ source: "shopify" }))).toBeNull();
    expect(resolveTarget(pick({ source: "shopify", reportType: "orders" }))).toEqual({
      source: "shopify",
      reportType: "orders",
      sourceLabel: "Shopify",
      reportLabel: "Orders",
    });
  });

  it("builds an 'Other' report from the names that were typed", () => {
    expect(resolveTarget(pick({ source: "custom", sourceName: "  BlueDart ", reportName: "Courier invoice (Sept)" }))).toEqual({
      source: "custom",
      sourceName: "BlueDart",
      reportType: "courier_invoice_sept",
      sourceLabel: "BlueDart",
      reportLabel: "Courier invoice (Sept)",
    });
  });

  it("needs both names for 'Other', and a report name that leaves something once cleaned up", () => {
    expect(resolveTarget(pick({ source: "custom", sourceName: "BlueDart" }))).toBeNull();
    expect(resolveTarget(pick({ source: "custom", reportName: "Invoices" }))).toBeNull();
    expect(resolveTarget(pick({ source: "custom", sourceName: "BlueDart", reportName: "***" }))).toBeNull();
  });
});

describe("selectionQuery", () => {
  it("is empty when nothing is chosen", () => {
    expect(selectionQuery(EMPTY_SELECTION)).toBe("");
  });

  it("carries only what was chosen, and survives a round trip through URLSearchParams", () => {
    const query = selectionQuery(pick({ source: "custom", sourceName: "Blue & Dart", reportName: "Courier invoice" }));
    const params = new URLSearchParams(query);
    expect(params.get("source")).toBe("custom");
    expect(params.get("name")).toBe("Blue & Dart");
    expect(params.get("reportName")).toBe("Courier invoice");
    expect(params.has("report")).toBe(false);

    expect(selectionQuery(pick({ source: "meta_ads", reportType: "campaign_performance" }))).toBe("source=meta_ads&report=campaign_performance");
  });
});
