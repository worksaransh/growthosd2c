// Builds every export from real, imported data, then proves the formulas work: the workbook is read back, every derived
// cell is recalculated from the cells it points at, and the results must equal the export's own rows and totals; and the
// totals must equal figures worked out independently from the generated source files.
import { ALL_PERMISSIONS } from "@/lib/access/permissions";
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
import { saveExpense, setCost, setProductCosts, type CostActor } from "@/lib/costs/service";
import { SAMPLE_PRODUCTS } from "@/lib/samples/catalog";
import { createTenant, importFile, type Tenant } from "@/tests/db/harness";
import { expectWorkbookToAgree } from "@/tests/export-workbook";
import { EXPORTS, isPeriodless, type ExportId } from "./catalog";
import { sheetToCsv, totalsOf } from "./csv";
import { buildExport, type ExportContext } from "./datasets";
import { ALERT_BUILDERS } from "./alert-datasets";
import { INVENTORY_BUILDERS } from "./inventory-datasets";
import { SETTINGS_BUILDERS } from "./settings-datasets";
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
      granted: new Set(ALL_PERMISSIONS),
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

  // The exports of a period's imported data. The cost exports describe the setup as it is now and the activity log is the audit trail, not imported data:
  // both have their own checks (below, and in lib/settings/settings.db.test.ts).
  describe.each((Object.keys(EXPORTS) as ExportId[]).filter((id) => !isPeriodless(id) && !(id in SETTINGS_BUILDERS)))("%s", (id) => {
    it("has a workbook whose every formula works out to the figures in its rows and totals", async () => {
      const document = await build(id);
      expect(document.sheets[0].rows.length).toBeGreaterThan(0);
      expectWorkbookToAgree(await documentToXlsx(document), document);
    });

    it("has a CSV with a heading, one line per row and, where the sheet adds up, a totals line", async () => {
      const document = await build(id);
      const lines = sheetToCsv(document.sheets[0], TZ).replace(/^﻿/, "").trimEnd().split("\r\n");
      expect(lines.length).toBeGreaterThanOrEqual(1 + document.sheets[0].rows.length + (document.sheets[0].totals ? 1 : 0));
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

  describe("the cost exports", () => {
    // The setup exports of Cost Master; the alert exports are periodless too, and have their own checks (lib/alerts/alerts.db.test.ts).
    const COST_IDS = (Object.keys(EXPORTS) as ExportId[]).filter((id) => isPeriodless(id) && !(id in ALERT_BUILDERS) && !(id in INVENTORY_BUILDERS));

    beforeAll(async () => {
      const actor: CostActor = { id: tenant.userId, businessId: tenant.businessId, permissions: ["manage.costs"] };
      await setProductCosts(actor, SAMPLE_PRODUCTS.map((product) => ({ sku: product.sku, value: String(product.cost), effectiveFrom: "2000-01-01" })));
      await setCost(actor, { costType: "cogs", scope: "sku", scopeRef: "PEN-GEL-BLU", amountType: "fixed", value: "70", effectiveFrom: "2026-10-01" });
      await setCost(actor, { costType: "packaging", scope: "global", scopeRef: null, amountType: "fixed", value: "12", effectiveFrom: "2000-01-01", note: "boxes" });
      await setCost(actor, { costType: "payment_fee", scope: "global", scopeRef: null, amountType: "percentage", value: "2", effectiveFrom: "2000-01-01" });
      await saveExpense(actor, null, { category: "Rent", amount: "45000", date: "2026-08-01", recurrence: "monthly", isFixed: true });
      await saveExpense(actor, null, { category: "Photoshoot", amount: "30000", date: "2026-10-12", recurrence: "once", isFixed: false });
    });

    it("are the three setup exports, and they are the only ones without a period", () => {
      expect(COST_IDS.sort()).toEqual(["cost-periods", "expenses", "product-costs"]);
    });

    it.each(["product-costs", "cost-periods", "expenses"] as const)("%s: a workbook that works out, and a CSV with a heading and a line per row", async (id) => {
      const document = await build(id);
      expect(document.sheets[0].rows.length).toBeGreaterThan(0);
      expectWorkbookToAgree(await documentToXlsx(document), document);
      const lines = sheetToCsv(document.sheets[0], TZ, document.notes).replace(/^﻿/, "").trimEnd().split("\r\n");
      expect(lines.length).toBeGreaterThanOrEqual(1 + document.sheets[0].rows.length);
    });

    it("say what they are and the day they describe, with no period", async () => {
      for (const id of COST_IDS) {
        const notes = new Map((await build(id)).notes);
        expect(notes.get("Export"), id).toBe(EXPORTS[id].title);
        expect(notes.get("As of"), id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(notes.get("Business"), id).toBe("TEST exports");
        expect(notes.has("Period"), id).toBe(false);
      }
    });

    it("product-costs: every SKU that sold, with the cost in force today and what it sold for", async () => {
      const document = await build("product-costs");
      const rows = document.sheets[0].rows;
      expect(rows).toHaveLength(SAMPLE_PRODUCTS.length);
      const pen = rows.find((row) => row.sku === "PEN-GEL-BLU")!;
      expect(pen.cost).toBe(70);
      expect(pen.since).toBe("2026-10-01");
      const notebook = rows.find((row) => row.sku === "NB-A5-RUL")!;
      expect(notebook.cost).toBe(48);
      expect(notebook.since).toBe("the start");
      expect(rows.every((row) => typeof row.units === "number" && (row.units as number) > 0)).toBe(true);
      expect(new Map(document.notes).get("Coverage")).toMatch(new RegExp(`^${SAMPLE_PRODUCTS.length} of ${SAMPLE_PRODUCTS.length} SKUs`));
    });

    it("cost-periods: one row for every period of every cost, including both periods of the SKU that changed", async () => {
      const document = await build("cost-periods");
      const rows = document.sheets[0].rows;
      expect(rows).toHaveLength(SAMPLE_PRODUCTS.length + 1 + 2);
      const pen = rows.filter((row) => row.appliesTo === "SKU: PEN-GEL-BLU");
      expect(pen.map((row) => [row.amount, row.from, row.until])).toEqual([
        [62, "the start", "2026-09-30"],
        [70, "2026-10-01", "no end"],
      ]);
      expect(rows.find((row) => row.cost === "Packaging")).toMatchObject({ appliesTo: "Everything", how: "Rupees", amount: 12, from: "the start", note: "boxes" });
      expect(rows.find((row) => row.cost === "Payment gateway fee (estimate)")).toMatchObject({ how: "Percentage", amount: 2, meaning: "2%" });
    });

    it("expenses: monthly and one-off, with the amount per month for the monthly one", async () => {
      const rows = (await build("expenses")).sheets[0].rows;
      expect(rows.map((row) => [row.category, row.kind, row.often, row.amount, row.from, row.until])).toEqual([
        ["Photoshoot", "Other", "Once", 30000, "2026-10-12", null],
        ["Rent", "Fixed overhead", "Every month", 45000, "2026-08-01", "no end"],
      ]);
    });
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
