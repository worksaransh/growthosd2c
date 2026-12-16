// Loads the sample orders, parcels and payments through the real pipeline, gives the business a made-up set of costs, then asks the
// profitability queries for several periods and compares every figure with what the sample's own order-by-order logic
// (lib/samples/costs.ts, written out again in plain TypeScript) says each order earned and cost.
import { ALL_PERMISSIONS } from "@/lib/access/permissions";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { expensesInRange } from "@/lib/costs/expenses";
import type { ExpenseRow } from "@/lib/costs/types";
import { sheetToCsv, totalsOf } from "@/lib/export/csv";
import { buildExport, type ExportContext } from "@/lib/export/datasets";
import { documentToXlsx } from "@/lib/export/xlsx";
import { adsTruth, generateAds, googleCsv, metaCsv, rollUpToCampaigns } from "@/lib/samples/ads";
import { generatePayu, transactionsCsv } from "@/lib/samples/payu";
import { generateShipments, prozoCsv } from "@/lib/samples/prozo";
import { generateOrders, shopifyCsv } from "@/lib/samples/shopify";
import { SAMPLE_EXPENSES, SAMPLE_RULES, ordersTruth, productsTruth, summarizeTruth, type SampleReports } from "@/lib/samples/costs";
import { createTenant, importFile, type Tenant } from "@/tests/db/harness";
import { expectWorkbookToAgree } from "@/tests/export-workbook";
import { adChannelCoverage, adCoverage, adSplit } from "./marketing";
import { shipmentCoverage } from "./operations";
import { paymentCoverage } from "./payments";
import { windowOf } from "./period";
import { buildStatement } from "./profit-statement";
import { orderCoverage } from "./sales";
import { profitByMonth } from "@/lib/dashboard/profit-months";
import { costTypesSet, profitByDay, profitByPayment, profitByProduct, profitByState, profitSummary } from "./profitability";

const TZ = "Asia/Kolkata";
const { orders } = generateOrders();
const { shipments } = generateShipments(orders);
const { transactions } = generatePayu(orders);

const FULL: SampleReports = { orders, shipments, transactions, rules: SAMPLE_RULES };
const { meta, google } = generateAds();
const metaCampaigns = rollUpToCampaigns(meta);

const EXPENSE_ROWS: ExpenseRow[] = SAMPLE_EXPENSES.map((expense, i) => ({ id: String(i), note: null, ...expense }));
const spendTruth = (from: string, to: string) => adsTruth(metaCampaigns, from, to).spend + adsTruth(google, from, to).spend;

/** The statement for a stretch of days, built from the sample's own order-by-order figures. */
const statementTruth = (from: string, to: string) =>
  buildStatement({
    profit: summarizeTruth(ordersTruth(FULL, from, to)),
    ordersCovered: "complete",
    shipmentsImported: true,
    ads: { spend: Math.round(spendTruth(from, to) * 100) / 100, covered: "complete" },
    expenses: expensesInRange(EXPENSE_ROWS, { from, to }),
  });

const PERIODS = [
  ["the whole sample", "2026-08-01", "2026-12-31"],
  ["October", "2026-10-01", "2026-10-31"],
  ["September", "2026-09-01", "2026-09-30"],
  ["a single day", "2026-10-15", "2026-10-15"],
  ["the day before a product cost changes", "2026-09-30", "2026-09-30"],
  ["the day it changes", "2026-10-01", "2026-10-01"],
  ["the days packaging goes up", "2026-10-13", "2026-10-16"],
  ["a week", "2026-10-05", "2026-10-11"],
  ["the last days, whose parcels are still on the way", "2026-10-27", "2026-11-05"],
  ["a range after the data ends", "2026-12-01", "2026-12-31"],
] as const;

/** Every number in `got` is `want`'s to the paisa (counts exactly), whatever the shape. */
function expectClose(got: unknown, want: unknown, path = "summary"): void {
  if (typeof want === "number") {
    expect(typeof got, path).toBe("number");
    if (Number.isInteger(want) && !path.match(/\.(actual|estimated|cost|uncostedValue|baseValue)$|revenue|Revenue|gst/)) expect(got, path).toBe(want);
    else expect(got as number, path).toBeCloseTo(want, 1);
    return;
  }
  for (const key of Object.keys(want as object)) expectClose((got as Record<string, unknown>)[key], (want as Record<string, unknown>)[key], `${path}.${key}`);
}

describe("profitability, against the database and the sample's own logic", () => {
  let tenant: Tenant;
  let context: ExportContext;

  beforeAll(async () => {
    tenant = await createTenant("profitability");
    await importFile(tenant, { source: "shopify", reportType: "orders", fileName: "SAMPLE-shopify-orders.csv", content: shopifyCsv(orders) });
    await importFile(tenant, { source: "prozo", reportType: "shipments", fileName: "SAMPLE-prozo-shipments.csv", content: prozoCsv(shipments) });
    await importFile(tenant, { source: "payu", reportType: "transactions", fileName: "SAMPLE-payu-transactions.csv", content: transactionsCsv(transactions) });
    await importFile(tenant, { source: "meta_ads", reportType: "campaign_performance", fileName: "SAMPLE-meta-campaigns.csv", content: metaCsv(metaCampaigns, "campaign") });
    await importFile(tenant, { source: "google_ads", reportType: "campaign_performance", fileName: "SAMPLE-google-campaigns.csv", content: googleCsv(google) });
    await db.costRule.createMany({
      data: SAMPLE_RULES.map((rule) => ({
        businessId: tenant.businessId,
        costType: rule.type,
        scope: rule.scope,
        scopeRef: rule.ref,
        amountType: rule.amountType,
        value: rule.value,
        effectiveFrom: new Date(`${rule.from}T00:00:00Z`),
        effectiveTo: rule.to ? new Date(`${rule.to}T00:00:00Z`) : null,
      })),
    });
    await db.expense.createMany({
      data: SAMPLE_EXPENSES.map((expense) => ({
        businessId: tenant.businessId,
        category: expense.category,
        amount: expense.amount,
        date: new Date(`${expense.date}T00:00:00Z`),
        endDate: expense.endDate ? new Date(`${expense.endDate}T00:00:00Z`) : null,
        recurrence: expense.recurrence,
        isFixed: expense.isFixed,
      })),
    });
    const range = { from: "2026-10-01", to: "2026-10-31" };
    context = {
      businessId: tenant.businessId,
      businessName: "TEST profitability",
      timeZone: TZ,
      range,
      window: windowOf(range, TZ),
      personal: true,
      granted: new Set(ALL_PERMISSIONS),
      requestedBy: "tester@example.com",
      generatedAt: new Date("2026-11-05T10:00:00Z"),
      coverage: await orderCoverage(tenant.businessId, TZ),
      adCoverage: await adCoverage(tenant.businessId),
      shipmentCoverage: await shipmentCoverage(tenant.businessId, TZ),
      paymentCoverage: await paymentCoverage(tenant.businessId, TZ),
      sampleImports: 5,
    };
  }, 300_000);
  afterAll(async () => {
    await tenant?.dispose();
  });

  describe.each(PERIODS)("%s", (_name, from, to) => {
    const w = windowOf({ from, to }, TZ);
    const truth = () => ordersTruth(FULL, from, to);

    it("matches the order-by-order figures: revenue, product cost, per-order costs, shipping, returns and payment fees", async () => {
      const got = await profitSummary(tenant.businessId, w, TZ);
      expectClose(got, summarizeTruth(truth()));
    });

    it("adds up by day, with no gap in the days", async () => {
      const days = await profitByDay(tenant.businessId, w, { from, to }, TZ);
      const length = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
      expect(days).toHaveLength(length);
      const total = summarizeTruth(truth());
      expect(days.reduce((sum, day) => sum + day.keptRevenue, 0)).toBeCloseTo(total.keptRevenue, 1);
      expect(days.reduce((sum, day) => sum + day.cogs.actual, 0)).toBeCloseTo(total.cogs.actual, 1);
      expect(days.reduce((sum, day) => sum + day.shipping.actual + day.rtoCost.actual, 0)).toBeCloseTo(total.shipping.actual + total.rtoCost.actual, 1);
      expect(days.reduce((sum, day) => sum + day.orders, 0)).toBe(total.orders);
    });

    it("splits cod from prepaid without losing or inventing an order", async () => {
      const slices = await profitByPayment(tenant.businessId, w, TZ);
      const all = truth();
      for (const slice of slices) expectClose(slice, summarizeTruth(all.filter((order) => order.stood && order.paymentType === slice.key)), `payment ${slice.key}`);
      expect(slices.reduce((sum, slice) => sum + slice.orders, 0)).toBe(summarizeTruth(all).orders);
    });

    it("works out each product's contribution, and the products add up to the same totals as the orders", async () => {
      const got = await profitByProduct(tenant.businessId, w, TZ, 1000);
      const all = truth();
      const want = productsTruth(all);
      expect(got.map((row) => row.key)).toEqual(want.map((row) => row.key));
      for (const [i, row] of got.entries()) {
        for (const field of ["units", "returnedUnits", "revenue", "cogs", "cogsEstimated", "uncostedValue", "packaging", "shipping", "rtoCost", "paymentFees", "contribution"] as const) {
          expect(row[field], `${row.key} ${field}`).toBeCloseTo(want[i][field], 1);
        }
      }
      const total = summarizeTruth(all);
      expect(got.reduce((sum, row) => sum + row.revenue, 0)).toBeCloseTo(total.keptRevenue, 0);
      expect(got.reduce((sum, row) => sum + row.cogs, 0)).toBeCloseTo(total.cogs.actual, 0);
      expect(got.reduce((sum, row) => sum + row.packaging, 0)).toBeCloseTo(total.packaging.cost + total.warehouse.cost + total.other.cost, 0);
      expect(got.reduce((sum, row) => sum + row.shipping, 0)).toBeCloseTo(total.shipping.actual + total.shipping.estimated, 0);
      expect(got.reduce((sum, row) => sum + row.rtoCost, 0)).toBeCloseTo(total.rtoCost.actual + total.rtoCost.estimated, 0);
      expect(got.reduce((sum, row) => sum + row.paymentFees, 0)).toBeCloseTo(total.paymentFees.actual + total.paymentFees.estimated, 0);
    });
  });

  it("takes returned (RTO) orders out of revenue and product cost, and charges their shipping both ways as return cost", async () => {
    const w = windowOf({ from: "2026-08-01", to: "2026-10-31" }, TZ);
    const got = await profitSummary(tenant.businessId, w, TZ);
    expect(got.rtoOrders).toBeGreaterThan(20);
    expect(got.rtoRevenue).toBeGreaterThan(0);
    expect(got.keptRevenue).toBeCloseTo(got.netRevenue - got.rtoRevenue, 1);
    expect(got.keptOrders).toBe(got.orders - got.rtoOrders);
    expect(got.rtoCost.actual).toBeGreaterThan(0);
    expect(got.rtoCost.actualOrders).toBe(got.rtoOrders);
  });

  it("uses a sales channel's own rule ahead of the store-wide one: draft orders carry no packaging", async () => {
    const w = windowOf({ from: "2026-10-01", to: "2026-10-14" }, TZ);
    const got = await profitSummary(tenant.businessId, w, TZ);
    const drafts = orders.filter((order) => order.source === "shopify_draft_order" && !order.cancelledAt && order.createdAt >= new Date("2026-09-30T18:30:00Z") && order.createdAt < new Date("2026-10-14T18:30:00Z")).length;
    expect(drafts).toBeGreaterThan(0);
    // Everything else is ₹12 a box, and nothing is missing.
    expect(got.packaging.cost).toBeCloseTo((got.orders - drafts) * 12, 1);
    expect(got.packaging.ordersWithout).toBe(0);
  });

  it("leaves the orders of a period with no orders at all as zeros", async () => {
    const got = await profitSummary(tenant.businessId, windowOf({ from: "2026-12-01", to: "2026-12-31" }, TZ), TZ);
    expect(got).toMatchObject({ orders: 0, keptRevenue: 0, netRevenue: 0, rtoOrders: 0 });
    expect(got.cogs).toMatchObject({ actual: 0, uncostedValue: 0 });
  });

  it("splits by state without losing an order", async () => {
    const w = windowOf({ from: "2026-10-01", to: "2026-10-31" }, TZ);
    const states = await profitByState(tenant.businessId, w, TZ, 100);
    const total = await profitSummary(tenant.businessId, w, TZ);
    expect(states.reduce((sum, slice) => sum + slice.orders, 0)).toBe(total.orders);
    expect(states.reduce((sum, slice) => sum + slice.keptRevenue, 0)).toBeCloseTo(total.keptRevenue, 1);
  });

  it("knows which cost types have been set at all", async () => {
    expect([...(await costTypesSet(tenant.businessId))].sort()).toEqual(["cod_fee", "cogs", "other", "packaging", "payment_fee", "reverse_shipping", "shipping", "warehouse"]);
  });

  describe("the statements and the profitability exports", () => {
    const build = (id: "contribution-daily" | "product-profitability" | "pnl", range = { from: "2026-10-01", to: "2026-10-31" }) =>
      buildExport(id, { ...context, range, window: windowOf(range, TZ) });
    const total = (document: Awaited<ReturnType<typeof build>>, key: string): number => Number(totalsOf(document.sheets[0])[key]);

    it("builds the statement for a period from the database's figures the way the sample's own figures build it", async () => {
      const w = windowOf({ from: "2026-10-01", to: "2026-10-31" }, TZ);
      const got = buildStatement({
        profit: await profitSummary(tenant.businessId, w, TZ),
        ordersCovered: "complete",
        shipmentsImported: true,
        ads: { spend: Math.round(spendTruth("2026-10-01", "2026-10-31") * 100) / 100, covered: "complete" },
        expenses: expensesInRange(EXPENSE_ROWS, { from: "2026-10-01", to: "2026-10-31" }),
      });
      const want = statementTruth("2026-10-01", "2026-10-31");
      expect(got.contributionBeforeMarketing).toBeCloseTo(want.contributionBeforeMarketing, 1);
      expect(got.contribution).toBeCloseTo(want.contribution, 1);
      expect(got.operatingProfit).toBeCloseTo(want.operatingProfit!, 1);
      expect(got.status).toBe(want.status);
      expect(got.lines.map((line) => line.status)).toEqual(want.lines.map((line) => line.status));
    });

    it("reads Meta and Google spend apart for a period, each with its own coverage, adding up to the total", async () => {
      const range = { from: "2026-10-01", to: "2026-10-31" };
      const split = await adSplit(tenant.businessId, range, await adChannelCoverage(tenant.businessId));
      expect(split.meta.spend).toBeCloseTo(adsTruth(metaCampaigns, range.from, range.to).spend, 1);
      expect(split.google.spend).toBeCloseTo(adsTruth(google, range.from, range.to).spend, 1);
      expect(split.meta.covered).toBe("complete");
      expect(split.google.covered).toBe("complete");
      // A period after both reports end is not covered by either channel: Missing, not a zero.
      const after = await adSplit(tenant.businessId, { from: "2027-03-01", to: "2027-03-31" }, await adChannelCoverage(tenant.businessId));
      expect(after.meta.covered).toBe("none");
      expect(after.google.covered).toBe("none");
    });

    it("takes the sample expenses off contribution: monthly amounts by day, a one-off on its date", () => {
      const october = expensesInRange(EXPENSE_ROWS, { from: "2026-10-01", to: "2026-10-31" });
      // Rent and salaries for the whole month, software for the 20 days it ran, and the photoshoot on its day.
      expect(october.fixed).toBeCloseTo(45000 + 120000 + (8000 * 20) / 31, 2);
      expect(october.other).toBe(30000);
    });

    it("contribution-daily: 31 days, and the totals are the independently worked-out figures", async () => {
      const document = await build("contribution-daily");
      const truth = summarizeTruth(ordersTruth(FULL, "2026-10-01", "2026-10-31"));
      const statement = statementTruth("2026-10-01", "2026-10-31");
      expect(document.sheets[0].rows).toHaveLength(31);
      expect(total(document, "orders")).toBe(truth.orders);
      expect(total(document, "rto")).toBe(truth.rtoOrders);
      expect(total(document, "net")).toBeCloseTo(truth.netRevenue, 1);
      expect(total(document, "rtoRevenue")).toBeCloseTo(truth.rtoRevenue, 1);
      expect(total(document, "kept")).toBeCloseTo(truth.keptRevenue, 1);
      expect(total(document, "cogs")).toBeCloseTo(truth.cogs.actual + truth.cogs.estimated, 1);
      expect(total(document, "before")).toBeCloseTo(statement.contributionBeforeMarketing, 1);
      expect(total(document, "marketing")).toBeCloseTo(spendTruth("2026-10-01", "2026-10-31"), 1);
      expect(total(document, "marketingMeta")).toBeCloseTo(adsTruth(metaCampaigns, "2026-10-01", "2026-10-31").spend, 1);
      expect(total(document, "marketingGoogle")).toBeCloseTo(adsTruth(google, "2026-10-01", "2026-10-31").spend, 1);
      expect(total(document, "marketingMeta") + total(document, "marketingGoogle")).toBeCloseTo(total(document, "marketing"), 1);
      expect(total(document, "contribution")).toBeCloseTo(statement.contribution, 1);
      expect(total(document, "margin")).toBeCloseTo(statement.contribution / truth.keptRevenue, 4);
    });

    it("product-profitability: every product, adding up to the contribution before marketing", async () => {
      const document = await build("product-profitability");
      const truth = productsTruth(ordersTruth(FULL, "2026-10-01", "2026-10-31"));
      expect(document.sheets[0].rows.map((row) => row.sku)).toEqual(truth.map((row) => row.key));
      expect(total(document, "contribution")).toBeCloseTo(statementTruth("2026-10-01", "2026-10-31").contributionBeforeMarketing, 0);
      expect(total(document, "revenue")).toBeCloseTo(statementTruth("2026-10-01", "2026-10-31").keptRevenue, 0);
    });

    it("pnl: a row for each month, each month's contribution and operating profit as worked out independently, and the months add up", async () => {
      const range = { from: "2026-08-03", to: "2026-10-31" };
      const document = await build("pnl", range);
      const rows = document.sheets[0].rows;
      expect(rows.map((row) => row.month)).toEqual(["2026-08", "2026-09", "2026-10"]);
      expect(rows.map((row) => row.days)).toEqual(["2026-08-03 to 2026-08-31", "Whole month", "Whole month"]);
      for (const [month, from, to] of [["2026-08", "2026-08-03", "2026-08-31"], ["2026-09", "2026-09-01", "2026-09-30"], ["2026-10", "2026-10-01", "2026-10-31"]] as const) {
        const row = rows.find((entry) => entry.month === month)!;
        const want = statementTruth(from, to);
        expect(row.kept as number, month).toBeCloseTo(want.keptRevenue, 1);
        expect(row.contribution as number, month).toBeCloseTo(want.contribution, 1);
        expect(row.profit as number, month).toBeCloseTo(want.operatingProfit!, 1);
      }
      const whole = statementTruth(range.from, range.to);
      expect(total(document, "contribution")).toBeCloseTo(whole.contribution, 0);
      expect(total(document, "profit")).toBeCloseTo(whole.operatingProfit!, 0);
    });

    it("pnl leaves the profit columns out when no expenses are entered, and says so", async () => {
      const other = await createTenant("profit-no-expenses");
      try {
        await importFile(other, { source: "shopify", reportType: "orders", fileName: "SAMPLE-shopify-orders.csv", content: shopifyCsv(orders.slice(0, 200)) });
        const range = { from: "2026-08-03", to: "2026-08-20" };
        const document = await buildExport("pnl", { ...context, businessId: other.businessId, range, window: windowOf(range, TZ), coverage: await orderCoverage(other.businessId, TZ), adCoverage: null, shipmentCoverage: null });
        const keys = document.sheets[0].columns.map((column) => column.key);
        expect(keys).toContain("contribution");
        expect(keys).not.toContain("profit");
        expect(keys).not.toContain("fixed");
        expect(new Map(document.notes).get("Operating profit")).toMatch(/Not worked out: no expenses/);
        expect(new Map(document.notes).get("Orders that came back (RTO)")).toMatch(/No shipments report is imported/);
        expect(new Map(document.notes).get("Costs not included (no figure at all)")).toMatch(/Product cost \(COGS\)/);
      } finally {
        await other.dispose();
      }
    });

    it.each(["contribution-daily", "product-profitability", "pnl"] as const)("%s: a workbook that works out, a CSV with a heading, rows and totals, and the notes on what is left out", async (id) => {
      const document = await build(id, { from: "2026-08-03", to: "2026-10-31" });
      expect(document.sheets[0].rows.length).toBeGreaterThan(0);
      expectWorkbookToAgree(await documentToXlsx(document), document);
      const lines = sheetToCsv(document.sheets[0], TZ, document.notes).replace(/^﻿/, "").trimEnd().split("\r\n");
      expect(lines.length).toBeGreaterThanOrEqual(1 + document.sheets[0].rows.length + 1);
      const notes = new Map(document.notes);
      expect(notes.get("Trust in the contribution")).toMatch(/^(Calculated|Estimated|Partial)\./);
      expect(notes.has("Costs not included (no figure at all)")).toBe(true);
      expect(notes.get("Period")).toBe("3 Aug – 31 Oct 2026");
    });

    it("pnl: the second sheet says where each line comes from", async () => {
      const document = await build("pnl");
      expect(document.sheets).toHaveLength(2);
      const lines = document.sheets[1].rows;
      expect(lines.map((line) => line.line)).toEqual(expect.arrayContaining(["Net revenue", "Product cost (COGS)", "Contribution", "Operating profit"]));
      expect(lines.every((line) => typeof line.basis === "string" && (line.basis as string).length > 10)).toBe(true);
    });

    it("pnl says so in the file when a long range is cut to its latest months", async () => {
      const long = { from: "2022-01-01", to: "2026-10-31" }; // 58 months: only the latest 24 are listed
      const document = await build("pnl", long);
      expect(document.sheets[0].rows).toHaveLength(24);
      expect(document.sheets[0].rows[0].month).toBe("2024-11");
      const note = document.notes.find((entry) => entry[0] === "Months shown");
      expect(note?.[1]).toMatch(/covers 58 months/);
      expect(note?.[1]).toMatch(/latest 24 are listed/);
      expect((await build("pnl")).notes.some((entry) => entry[0] === "Months shown")).toBe(false); // a short range carries no such note
    });

    it("splits a range into calendar months that add up to the range", async () => {
      const range = { from: "2026-08-10", to: "2026-10-20" };
      const months = await profitByMonth({
        businessId: tenant.businessId,
        timeZone: TZ,
        range,
        orders: context.coverage,
        ads: context.adCoverage,
        shipmentsImported: true,
        expenses: await db.expense.findMany({ where: { businessId: tenant.businessId } }).then((rows) =>
          rows.map((row) => ({ id: row.id, category: row.category, amount: Number(row.amount), date: row.date.toISOString().slice(0, 10), endDate: row.endDate ? row.endDate.toISOString().slice(0, 10) : null, recurrence: row.recurrence, isFixed: row.isFixed, note: null })),
        ),
      });
      expect(months.map((month) => [month.month, month.partial, month.range.from, month.range.to])).toEqual([
        ["2026-08", true, "2026-08-10", "2026-08-31"],
        ["2026-09", false, "2026-09-01", "2026-09-30"],
        ["2026-10", true, "2026-10-01", "2026-10-20"],
      ]);
      const whole = await profitSummary(tenant.businessId, windowOf(range, TZ), TZ);
      expect(months.reduce((sum, month) => sum + month.profit.keptRevenue, 0)).toBeCloseTo(whole.keptRevenue, 1);
      expect(months.reduce((sum, month) => sum + month.profit.orders, 0)).toBe(whole.orders);
    });
  });

  it("ignores another business's costs, parcels and payments", async () => {
    const other = await createTenant("profitability-other");
    try {
      await importFile(other, { source: "shopify", reportType: "orders", fileName: "SAMPLE-shopify-orders.csv", content: shopifyCsv(orders.slice(0, 80)) });
      const w = windowOf({ from: "2026-08-01", to: "2026-12-31" }, TZ);
      const got = await profitSummary(other.businessId, w, TZ);
      expect(got.orders).toBeGreaterThan(0);
      // No rules, no parcels, no payments of its own: nothing is borrowed from the first business.
      expect(got.cogs.actual).toBe(0);
      expect(got.cogs.uncostedValue).toBeCloseTo(got.cogs.baseValue, 1);
      expect(got.shipping.actualOrders).toBe(0);
      expect(got.paymentFees.actualOrders).toBe(0);
      expect(got.packaging.ordersWithout).toBe(got.orders);
    } finally {
      await other.dispose();
    }
  });
});

describe("profitability, when reports or costs are missing", () => {
  const SOME_RULES = SAMPLE_RULES;

  async function setUp(label: string, reports: { shipments: boolean; payments: boolean; rules: boolean }) {
    const tenant = await createTenant(label);
    await importFile(tenant, { source: "shopify", reportType: "orders", fileName: "SAMPLE-shopify-orders.csv", content: shopifyCsv(orders) });
    if (reports.shipments) await importFile(tenant, { source: "prozo", reportType: "shipments", fileName: "SAMPLE-prozo-shipments.csv", content: prozoCsv(shipments) });
    if (reports.payments) await importFile(tenant, { source: "payu", reportType: "transactions", fileName: "SAMPLE-payu-transactions.csv", content: transactionsCsv(transactions) });
    if (reports.rules) {
      await db.costRule.createMany({
        data: SOME_RULES.map((rule) => ({
          businessId: tenant.businessId,
          costType: rule.type,
          scope: rule.scope,
          scopeRef: rule.ref,
          amountType: rule.amountType,
          value: rule.value,
          effectiveFrom: new Date(`${rule.from}T00:00:00Z`),
          effectiveTo: rule.to ? new Date(`${rule.to}T00:00:00Z`) : null,
        })),
      });
    }
    return tenant;
  }

  const OCTOBER = { from: "2026-10-01", to: "2026-10-31" };
  const w = windowOf(OCTOBER, TZ);

  it("estimates every order's shipping and payment fee from the rules when no shipments or payments report was imported", async () => {
    const tenant = await setUp("profit-no-reports", { shipments: false, payments: false, rules: true });
    try {
      const got = await profitSummary(tenant.businessId, w, TZ);
      const truth = summarizeTruth(ordersTruth({ orders, shipments: [], transactions: [], rules: SAMPLE_RULES }, OCTOBER.from, OCTOBER.to));
      expectClose(got, truth);
      expect(got.shipping.actualOrders).toBe(0);
      expect(got.shipping.estimatedOrders).toBe(got.orders);
      expect(got.paymentFees.actualOrders).toBe(0);
      expect(got.paymentFees.estimatedOrders).toBe(got.paymentFees.orders);
      // With no parcel report, no order is known to have come back: nothing is taken out of revenue.
      expect(got.rtoOrders).toBe(0);
      expect(got.keptRevenue).toBeCloseTo(got.netRevenue, 1);
    } finally {
      await tenant.dispose();
    }
  });

  it("counts a cost as missing, never as zero, when there is neither a report nor a rule for it", async () => {
    const tenant = await setUp("profit-no-costs", { shipments: false, payments: false, rules: false });
    try {
      const got = await profitSummary(tenant.businessId, w, TZ);
      expectClose(got, summarizeTruth(ordersTruth({ orders, shipments: [], transactions: [], rules: [] }, OCTOBER.from, OCTOBER.to)));
      expect(got.cogs.actual).toBe(0);
      expect(got.cogs.uncostedValue).toBeCloseTo(got.cogs.baseValue, 1);
      expect(got.cogs.unitsCosted).toBe(0);
      expect(got.shipping.missingOrders).toBe(got.orders);
      expect(got.shipping.estimatedOrders).toBe(0);
      expect(got.paymentFees.missingOrders).toBe(got.paymentFees.orders);
      expect(got.packaging.ordersWithout).toBe(got.orders);
      expect(got.warehouse.ordersWithout).toBe(got.orders);
    } finally {
      await tenant.dispose();
    }
  });

  it("uses a store-wide product cost, marked as an estimate, only for SKUs that have none", async () => {
    const tenant = await setUp("profit-fallback", { shipments: true, payments: true, rules: false });
    try {
      const rules = [
        // Only some SKUs have their own cost; everything else falls back to 40% of what it sold for.
        ...SAMPLE_RULES.filter((rule) => rule.type === "cogs" && rule.scope === "sku" && ["PEN-GEL-BLU", "NB-A5-RUL", "DSK-ORG-1"].includes(rule.ref ?? "")),
        { type: "cogs" as const, scope: "global" as const, ref: null, amountType: "percentage" as const, value: 40, from: "2000-01-01", to: null },
      ];
      await db.costRule.createMany({
        data: rules.map((rule) => ({
          businessId: tenant.businessId,
          costType: rule.type,
          scope: rule.scope,
          scopeRef: rule.ref,
          amountType: rule.amountType,
          value: rule.value,
          effectiveFrom: new Date(`${rule.from}T00:00:00Z`),
          effectiveTo: rule.to ? new Date(`${rule.to}T00:00:00Z`) : null,
        })),
      });
      const got = await profitSummary(tenant.businessId, w, TZ);
      const truth = summarizeTruth(ordersTruth({ orders, shipments, transactions, rules }, OCTOBER.from, OCTOBER.to));
      expectClose(got, truth);
      expect(got.cogs.estimated).toBeGreaterThan(0);
      expect(got.cogs.actual).toBeGreaterThan(0);
      expect(got.cogs.uncostedValue).toBe(0);
      expect(got.cogs.unitsCosted).toBe(got.cogs.units);
    } finally {
      await tenant.dispose();
    }
  });

  it("applies a cost from the day it starts: orders before it are untouched", async () => {
    const tenant = await setUp("profit-dated", { shipments: false, payments: false, rules: false });
    try {
      await db.costRule.create({ data: { businessId: tenant.businessId, costType: "packaging", scope: "global", amountType: "fixed", value: 20, effectiveFrom: new Date("2026-10-10T00:00:00Z") } });
      const before = await profitSummary(tenant.businessId, windowOf({ from: "2026-10-01", to: "2026-10-09" }, TZ), TZ);
      const after = await profitSummary(tenant.businessId, windowOf({ from: "2026-10-10", to: "2026-10-31" }, TZ), TZ);
      expect(before.packaging.cost).toBe(0);
      expect(before.packaging.ordersWithout).toBe(before.orders);
      expect(after.packaging.cost).toBeCloseTo(after.orders * 20, 1);
      expect(after.packaging.ordersWithout).toBe(0);
    } finally {
      await tenant.dispose();
    }
  });
});
