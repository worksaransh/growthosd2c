// Builds every export from real, imported data, then proves the formulas work: the workbook is read back, every derived
// cell is recalculated from the cells it points at, and the results must equal the export's own rows and totals; and the
// totals must equal figures worked out independently from the generated source files.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { adsTruth, generateAds, googleCsv, metaCsv, rollUpToCampaigns } from "@/lib/samples/ads";
import { generatePayu, payuTruth, refundsCsv, settlementsCsv, transactionsCsv } from "@/lib/samples/payu";
import { generateShipments, prozoCsv, shipmentsTruth } from "@/lib/samples/prozo";
import { generateOrders, salesTruth, shopifyCsv } from "@/lib/samples/shopify";
import { adCoverage } from "@/lib/metrics/marketing";
import { shipmentCoverage } from "@/lib/metrics/operations";
import { paymentCoverage } from "@/lib/metrics/payments";
import { windowOf } from "@/lib/metrics/period";
import { orderCoverage } from "@/lib/metrics/sales";
import { createTenant, importFile, type Tenant } from "@/tests/db/harness";
import { expectWorkbookToAgree } from "@/tests/export-workbook";
import { EXPORTS, type ExportId } from "./catalog";
import { sheetToCsv, totalsOf } from "./csv";
import { buildExport, type ExportContext } from "./datasets";
import type { ExportDocument } from "./types";
import { documentToXlsx } from "./xlsx";

const TZ = "Asia/Kolkata";
const RANGE = { from: "2026-10-01", to: "2026-10-31" };
const { orders } = generateOrders();
const { meta, google } = generateAds();
const metaCampaigns = rollUpToCampaigns(meta);
const sales = salesTruth(orders, RANGE.from, RANGE.to);
const metaTruth = adsTruth(metaCampaigns, RANGE.from, RANGE.to);
const googleTruth = adsTruth(google, RANGE.from, RANGE.to);
const { shipments } = generateShipments(orders);
const shipmentTruth = shipmentsTruth(shipments, RANGE.from, RANGE.to);
const payu = generatePayu(orders);
const payuOctober = payuTruth(payu, RANGE.from, RANGE.to);

describe("exports, built from imported data", () => {
  let tenant: Tenant;
  let context: ExportContext;

  beforeAll(async () => {
    tenant = await createTenant("exports");
    await importFile(tenant, { source: "shopify", reportType: "orders", fileName: "SAMPLE-shopify-orders.csv", content: shopifyCsv(orders) });
    await importFile(tenant, { source: "meta_ads", reportType: "campaign_performance", fileName: "SAMPLE-meta-campaigns.csv", content: metaCsv(metaCampaigns, "campaign") });
    await importFile(tenant, { source: "google_ads", reportType: "campaign_performance", fileName: "SAMPLE-google-campaigns.csv", content: googleCsv(google) });
    await importFile(tenant, { source: "prozo", reportType: "shipments", fileName: "SAMPLE-prozo-shipments.csv", content: prozoCsv(shipments) });
    await importFile(tenant, { source: "payu", reportType: "transactions", fileName: "SAMPLE-payu-transactions.csv", content: transactionsCsv(payu.transactions) });
    await importFile(tenant, { source: "payu", reportType: "refunds", fileName: "SAMPLE-payu-refunds.csv", content: refundsCsv(payu.refunds) });
    await importFile(tenant, { source: "payu", reportType: "settlement", fileName: "SAMPLE-payu-settlement.csv", content: settlementsCsv(payu.settlements) });
    context = {
      businessId: tenant.businessId,
      businessName: "TEST exports",
      timeZone: TZ,
      range: RANGE,
      window: windowOf(RANGE, TZ),
      personal: true,
      requestedBy: "tester@example.com",
      generatedAt: new Date("2026-11-05T10:00:00Z"),
      coverage: await orderCoverage(tenant.businessId, TZ),
      adCoverage: await adCoverage(tenant.businessId),
      shipmentCoverage: await shipmentCoverage(tenant.businessId, TZ),
      paymentCoverage: await paymentCoverage(tenant.businessId, TZ),
      sampleImports: 7,
    };
  }, 300_000);
  afterAll(async () => {
    await tenant?.dispose();
  });

  const build = (id: ExportId) => buildExport(id, context);
  const total = (document: ExportDocument, key: string): number => Number(totalsOf(document.sheets[0])[key]);

  describe.each(Object.keys(EXPORTS) as ExportId[])("%s", (id) => {
    it("has a workbook whose every formula works out to the figures in its rows and totals", async () => {
      const document = await build(id);
      expect(document.sheets[0].rows.length).toBeGreaterThan(0);
      expectWorkbookToAgree(await documentToXlsx(document), document);
    });

    it("has a CSV with a heading, one line per row and a totals line", async () => {
      const document = await build(id);
      const lines = sheetToCsv(document.sheets[0], TZ).replace(/^﻿/, "").trimEnd().split("\r\n");
      expect(lines.length).toBeGreaterThanOrEqual(1 + document.sheets[0].rows.length + 1);
    });

    it("says what it is, which dates, how fresh the data is, and that sample data is in it", async () => {
      const document = await build(id);
      const notes = new Map(document.notes);
      expect(notes.get("Export")).toBe(EXPORTS[id].title);
      expect(notes.get("Period")).toBe("1–31 Oct 2026");
      expect(notes.get("Sample data")).toMatch(/sample data/i);
      expect([...notes.keys()].some((key) => /imported$/.test(key))).toBe(true);
    });
  });

  it("revenue-daily: 31 days whose totals are the independently worked-out sales figures", async () => {
    const document = await build("revenue-daily");
    expect(document.sheets[0].rows).toHaveLength(31);
    expect(total(document, "orders")).toBe(sales.orders);
    expect(total(document, "cancelled")).toBe(sales.cancelledOrders);
    expect(total(document, "netOrders")).toBe(sales.netOrders);
    expect(total(document, "gross")).toBeCloseTo(sales.gross, 2);
    expect(total(document, "discounts")).toBeCloseTo(sales.discounts, 2);
    expect(total(document, "cancellations")).toBeCloseTo(sales.cancellations, 2);
    expect(total(document, "refunds")).toBeCloseTo(sales.refunds, 2);
    expect(total(document, "net")).toBeCloseTo(sales.netRevenue, 2);
    expect(total(document, "units")).toBe(sales.units);
    expect(total(document, "aov")).toBeCloseTo(sales.netRevenue / sales.netOrders, 1);
  });

  it("revenue-by-state: the states add up to the orders that stood and their net revenue", async () => {
    const document = await build("revenue-by-state");
    expect(total(document, "orders")).toBe(sales.netOrders);
    expect(total(document, "net")).toBeCloseTo(sales.netRevenue, 2);
  });

  it("products: the SKUs add up to the units sold", async () => {
    for (const id of ["products", "revenue-by-product"] as const) {
      const document = await build(id);
      expect(total(document, "units")).toBe(sales.units);
    }
  });

  it("orders: one row per order placed, and the net revenue of the rows adds up to the period's", async () => {
    const document = await build("orders");
    expect(document.sheets[0].rows).toHaveLength(sales.orders);
    expect(total(document, "net")).toBeCloseTo(sales.netRevenue, 2);
    expect(total(document, "total")).toBeGreaterThan(0);
  });

  it("customers: one row per buyer", async () => {
    const document = await build("customers");
    expect(document.sheets[0].rows).toHaveLength(sales.customers);
  });

  it("meta-campaigns: the campaigns add up to the platform's own totals, and its ROAS is the claimed value over the spend", async () => {
    const document = await build("meta-campaigns");
    expect(document.sheets[0].rows).toHaveLength(Object.keys(metaTruth.byCampaign).length);
    expect(total(document, "spend")).toBeCloseTo(metaTruth.spend, 2);
    expect(total(document, "clicks")).toBe(metaTruth.clicks);
    expect(total(document, "impressions")).toBe(metaTruth.impressions);
    expect(total(document, "value")).toBeCloseTo(metaTruth.conversionValue, 2);
    expect(total(document, "roas")).toBeCloseTo(metaTruth.conversionValue / metaTruth.spend, 2);
    expect(total(document, "ctr")).toBeCloseTo(metaTruth.clicks / metaTruth.impressions, 6);
    expect(total(document, "cpc")).toBeCloseTo(metaTruth.spend / metaTruth.clicks, 2);
  });

  it("google-campaigns: the same, with the fractional conversions Google reports", async () => {
    const document = await build("google-campaigns");
    expect(document.sheets[0].rows).toHaveLength(Object.keys(googleTruth.byCampaign).length);
    expect(total(document, "spend")).toBeCloseTo(googleTruth.spend, 2);
    expect(total(document, "conversions")).toBeCloseTo(googleTruth.conversions, 2);
    expect(total(document, "roas")).toBeCloseTo(googleTruth.conversionValue / googleTruth.spend, 2);
  });

  it("ad-spend-daily: 31 days, and Meta plus Google equals the total on every row and in the totals", async () => {
    const document = await build("ad-spend-daily");
    expect(document.sheets[0].rows).toHaveLength(31);
    expect(total(document, "meta")).toBeCloseTo(metaTruth.spend, 2);
    expect(total(document, "google")).toBeCloseTo(googleTruth.spend, 2);
    expect(total(document, "spend")).toBeCloseTo(metaTruth.spend + googleTruth.spend, 2);
    for (const row of document.sheets[0].rows) expect(Number(row.spend)).toBeCloseTo(Number(row.meta) + Number(row.google), 2);
  });

  it("shipments: one row per parcel picked up, and the charges add up to the courier totals", async () => {
    const document = await build("shipments");
    expect(document.sheets[0].rows).toHaveLength(shipmentTruth.shipments);
    expect(total(document, "cost")).toBeCloseTo(shipmentTruth.cost, 2);
    expect(total(document, "attempts")).toBe(shipments.filter((s) => s.shippedAt >= context.window.start && s.shippedAt < context.window.end).reduce((sum, s) => sum + s.ndrAttempts, 0));
  });

  it.each(["shipping-by-courier", "shipping-by-state"] as const)("%s: the groups add up, and the rates are worked out from the totals", async (id) => {
    const document = await build(id);
    expect(total(document, "shipments")).toBe(shipmentTruth.shipments);
    expect(total(document, "delivered")).toBe(shipmentTruth.delivered);
    expect(total(document, "rto")).toBe(shipmentTruth.rto);
    expect(total(document, "ended")).toBe(shipmentTruth.delivered + shipmentTruth.rto);
    expect(total(document, "deliveryRate")).toBeCloseTo(shipmentTruth.delivered / (shipmentTruth.delivered + shipmentTruth.rto), 6);
    expect(total(document, "rtoRate")).toBeCloseTo(shipmentTruth.rto / (shipmentTruth.delivered + shipmentTruth.rto), 6);
    expect(total(document, "cost")).toBeCloseTo(shipmentTruth.cost, 2);
    expect(total(document, "costPer")).toBeCloseTo(shipmentTruth.cost / shipmentTruth.shipments, 2);
    expect(total(document, "rtoCost")).toBeCloseTo(shipmentTruth.rtoCost, 2);
  });

  it("payment-transactions: one row per attempt, and the amounts and fees add up", async () => {
    const document = await build("payment-transactions");
    expect(document.sheets[0].rows).toHaveLength(payuOctober.attempts);
    const worked = document.sheets[0].rows.filter((row) => row.status === "success");
    expect(worked.reduce((sum, row) => sum + Number(row.amount), 0)).toBeCloseTo(payuOctober.successAmount, 2);
    expect(worked.reduce((sum, row) => sum + Number(row.fee ?? 0), 0)).toBeCloseTo(payuOctober.fees, 2);
  });

  it("payment-modes: the modes add up, and the success rate and fee rate are worked out from the totals", async () => {
    const document = await build("payment-modes");
    expect(total(document, "attempts")).toBe(payuOctober.attempts);
    expect(total(document, "success")).toBe(payuOctober.success);
    expect(total(document, "collected")).toBeCloseTo(payuOctober.successAmount, 2);
    expect(total(document, "fees")).toBeCloseTo(payuOctober.fees, 2);
    expect(total(document, "successRate")).toBeCloseTo(payuOctober.success / (payuOctober.success + payuOctober.failed + payuOctober.cancelled), 6);
    expect(total(document, "feeRate")).toBeCloseTo((payuOctober.fees + payuOctober.tax) / payuOctober.successAmount, 6);
  });

  it("payment-refunds and payment-settlements: the totals are the refunds and payouts of the period", async () => {
    const refunds = await build("payment-refunds");
    expect(refunds.sheets[0].rows).toHaveLength(payuOctober.refundCount);
    expect(total(refunds, "amount")).toBeCloseTo(payuOctober.refundAmount, 2);
    const payouts = await build("payment-settlements");
    expect(payouts.sheets[0].rows).toHaveLength(payuOctober.settlementCount);
    expect(total(payouts, "gross")).toBeCloseTo(payuOctober.settledGross, 2);
    expect(total(payouts, "net")).toBeCloseTo(payuOctober.settledNet, 2);
  });

  it("leaves the platform's claims out of a campaign export when the files never reported them", async () => {
    const other = await createTenant("exports-unreported");
    try {
      const header = "Day,Campaign,Cost,Impressions,Clicks";
      const rows = google.slice(0, 30).map((row) => [row.date, row.campaign, row.spend.toFixed(2), row.impressions, row.clicks].join(","));
      await importFile(other, { source: "google_ads", reportType: "campaign_performance", fileName: "SAMPLE-google-no-claims.csv", content: [header, ...rows].join("\r\n") });
      const document = await buildExport("google-campaigns", { ...context, businessId: other.businessId, range: { from: "2026-08-03", to: "2026-09-01" }, window: windowOf({ from: "2026-08-03", to: "2026-09-01" }, TZ) });
      const keys = document.sheets[0].columns.map((column) => column.key);
      expect(keys).toContain("spend");
      expect(keys).not.toContain("conversions");
      expect(keys).not.toContain("roas");
    } finally {
      await other.dispose();
    }
  });
});
