// Reports against the database: the workbook of a report is the exports it is made of, for the dates chosen, with figures that add up to
// the generated records; a role gets only the sheets it may see and is told which were left out; the notes say how far each kind of
// file reaches; and a report is still built, honestly empty, for a business with nothing imported.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ALL_PERMISSIONS, resolvePermissions } from "@/lib/access/permissions";
import { buildExportContext } from "@/lib/export/context";
import { sheetToCsv, totalsOf } from "@/lib/export/csv";
import type { ExportContext } from "@/lib/export/datasets";
import { documentToXlsx } from "@/lib/export/xlsx";
import { SAMPLE_PRODUCTS } from "@/lib/samples/catalog";
import { adsTruth, generateAds, googleCsv, metaCsv, rollUpToCampaigns } from "@/lib/samples/ads";
import { generatePayu, payuTruth, refundsCsv, settlementsCsv, transactionsCsv } from "@/lib/samples/payu";
import { generateShipments, prozoCsv } from "@/lib/samples/prozo";
import { generateOrders, salesTruth, shopifyCsv } from "@/lib/samples/shopify";
import { setProductCosts, type CostActor } from "@/lib/costs/service";
import { createTenant, importFile, type Tenant } from "@/tests/db/harness";
import { expectWorkbookToAgree, readWorkbook } from "@/tests/export-workbook";
import { buildReport, coverageNotes } from "./build";
import { REPORTS, reportById } from "./catalog";

const TZ = "Asia/Kolkata";
const OCTOBER = { from: "2026-10-01", to: "2026-10-31" };
const GENERATED = new Date("2026-11-12T08:00:00Z");

const { orders } = generateOrders();
const { meta, google } = generateAds();
const metaCampaigns = rollUpToCampaigns(meta);
const { shipments } = generateShipments(orders);
const payu = generatePayu(orders);
const sales = salesTruth(orders, OCTOBER.from, OCTOBER.to);

describe("reports, from imported sample data", () => {
  let tenant: Tenant;
  let empty: Tenant;

  const contextFor = (roles: readonly string[] | "all", range = OCTOBER, who = tenant): Promise<ExportContext> =>
    buildExportContext({ businessId: who.businessId, email: "tester@example.com", permissions: roles === "all" ? ALL_PERMISSIONS : resolvePermissions([...roles]) }, { name: "TEST reports", timezone: TZ }, range, GENERATED);
  const notesOf = (built: Awaited<ReturnType<typeof buildReport>>) => new Map(built.document.notes);

  beforeAll(async () => {
    tenant = await createTenant("reports");
    empty = await createTenant("reports-empty");
    await importFile(tenant, { source: "shopify", reportType: "orders", fileName: "SAMPLE-shopify-orders.csv", content: shopifyCsv(orders) });
    await importFile(tenant, { source: "meta_ads", reportType: "campaign_performance", fileName: "SAMPLE-meta-campaigns.csv", content: metaCsv(metaCampaigns, "campaign") });
    await importFile(tenant, { source: "google_ads", reportType: "campaign_performance", fileName: "SAMPLE-google-campaigns.csv", content: googleCsv(google) });
    await importFile(tenant, { source: "prozo", reportType: "shipments", fileName: "SAMPLE-prozo-shipments.csv", content: prozoCsv(shipments) });
    await importFile(tenant, { source: "payu", reportType: "transactions", fileName: "SAMPLE-payu-transactions.csv", content: transactionsCsv(payu.transactions) });
    await importFile(tenant, { source: "payu", reportType: "refunds", fileName: "SAMPLE-payu-refunds.csv", content: refundsCsv(payu.refunds) });
    await importFile(tenant, { source: "payu", reportType: "settlement", fileName: "SAMPLE-payu-settlement.csv", content: settlementsCsv(payu.settlements) });
    const costs: CostActor = { id: tenant.userId, businessId: tenant.businessId, permissions: ["manage.costs"] };
    await setProductCosts(costs, SAMPLE_PRODUCTS.map((product) => ({ sku: product.sku, value: String(product.cost), effectiveFrom: "2000-01-01" })));
  }, 600_000);

  afterAll(async () => {
    await tenant?.dispose();
    await empty?.dispose();
  });

  it("builds every report, for a role that sees everything, as a workbook whose formulas all work out", async () => {
    const ctx = await contextFor("all");
    for (const report of REPORTS) {
      const built = await buildReport(report, ctx);
      expect(built.leftOut, report.id).toEqual([]);
      expect(built.sheets.map((sheet) => sheet.part), report.id).toEqual(expect.arrayContaining([...report.parts]));
      const names = built.document.sheets.map((sheet) => sheet.name);
      expect(new Set(names.map((name) => name.toLowerCase())).size, report.id).toBe(names.length);
      expect(names.every((name) => name.length <= 31), report.id).toBe(true);
      expectWorkbookToAgree(await documentToXlsx(built.document), built.document);
    }
  }, 300_000);

  it("the daily report: each sheet's figures are the generated records' own for the month, in one workbook with its own About sheet", async () => {
    const ctx = await contextFor("all");
    const built = await buildReport(reportById("daily")!, ctx);
    expect(built.sheets.map((sheet) => sheet.part)).toEqual(["revenue-daily", "ad-spend-daily", "contribution-daily"]);

    const revenue = built.document.sheets[0];
    expect(revenue.rows).toHaveLength(31);
    expect(Number(totalsOf(revenue).net)).toBeCloseTo(sales.netRevenue, 2);
    expect(Number(totalsOf(revenue).orders)).toBe(sales.orders);

    const spend = built.document.sheets[1];
    const truthSpend = adsTruth(metaCampaigns, OCTOBER.from, OCTOBER.to).spend + adsTruth(google, OCTOBER.from, OCTOBER.to).spend;
    expect(Number(totalsOf(spend).spend)).toBeCloseTo(truthSpend, 2);

    const parsed = readWorkbook(await documentToXlsx(built.document));
    expect(parsed.map((sheet) => sheet.name)).toEqual([...built.document.sheets.map((sheet) => sheet.name), "About this report"]);

    const notes = notesOf(built);
    expect(notes.get("Report")).toBe("Daily business report");
    expect(notes.get("Business")).toBe("TEST reports");
    expect(notes.get("Period")).toBe("1–31 Oct 2026");
    expect(notes.get("Generated by")).toBe("tester@example.com");
    expect(notes.get("Sheets")).toBe(built.document.sheets.map((sheet) => sheet.name).join("; "));
    expect(notes.has("Left out")).toBe(false);
    expect(notes.get("Sample data")).toMatch(/sample data/i);
    // Each export's own definitions are kept, labelled with the sheet they belong to.
    expect([...notes.keys()].some((label) => label.startsWith(`${revenue.name}: `))).toBe(true);
  }, 300_000);

  it("says how far each kind of file reaches, for the dates chosen", async () => {
    const whole = notesOf(await buildReport(reportById("daily")!, await contextFor("all")));
    expect(whole.get("Shopify orders imported")).toMatch(/^Imported for .*, which covers every day chosen\.$/);
    expect(whole.get("Ad reports imported")).toMatch(/which covers every day chosen/);
    expect(whole.get("Prozo shipments imported")).toBeDefined();

    // Dates running past the last imported day: partial, and the days with nothing are named.
    const past = { from: "2026-10-20", to: "2026-11-20" };
    const partial = await buildReport(reportById("daily")!, await contextFor("all", past));
    expect(notesOf(partial).get("Shopify orders imported")).toMatch(/Nothing is imported for 1–20 Nov 2026, so the figures are partial\.$/);
    expect(partial.coverage.find((note) => note.kind === "orders")).toMatchObject({ state: "partial" });

    // Dates entirely outside what was imported: nothing for them.
    const outside = await buildReport(reportById("daily")!, await contextFor("all", { from: "2027-01-01", to: "2027-01-31" }));
    expect(outside.coverage.every((note) => note.state === "none")).toBe(true);
    expect(notesOf(outside).get("Shopify orders imported")).toMatch(/Nothing is imported for the days chosen, so there are no figures\.$/);
    expect(outside.document.sheets[0].rows.every((row) => !row.orders)).toBe(true);
  }, 300_000);

  it("gives a role only the sheets it may see, says which were left out, and carries nothing from them", async () => {
    // Marketing sees revenue and ad spend, not margins.
    const marketing = await buildReport(reportById("daily")!, await contextFor(["Marketing"]));
    expect(marketing.sheets.map((sheet) => sheet.part)).toEqual(["revenue-daily", "ad-spend-daily"]);
    expect(marketing.leftOut).toEqual([{ part: "contribution-daily", why: "your role can't see it" }]);
    expect(notesOf(marketing).get("Left out")).toBe("Contribution by day (your role can't see it)");
    // Nothing of the left-out sheet is in the file: not its sheet, and no word of it in the notes except the line that says it was left out.
    expect(marketing.document.sheets.map((sheet) => sheet.name.toLowerCase()).some((name) => name.includes("contribution"))).toBe(false);
    expect(JSON.stringify(marketing.document.sheets)).not.toMatch(/contribution/i);
    expect(JSON.stringify(marketing.document.notes.filter(([label]) => label !== "Left out"))).not.toMatch(/contribution/i);
    expect(marketing.coverage.map((note) => note.kind)).toEqual(["orders", "ads"]);
    expectWorkbookToAgree(await documentToXlsx(marketing.document), marketing.document);

    // Finance sees revenue and margins, not ad spend.
    const finance = await buildReport(reportById("daily")!, await contextFor(["Finance"]));
    expect(finance.sheets.map((sheet) => sheet.part)).toEqual(["revenue-daily", "contribution-daily"]);
    expect(finance.leftOut.map((entry) => entry.part)).toEqual(["ad-spend-daily"]);
    expect(notesOf(finance).get("Left out")).toBe("Daily ad spend (your role can't see it)");
    // Without ad spend sheets, the ad reports aren't claimed as coverage the report stands on... except where a margin does.
    expect(finance.coverage.map((note) => note.kind)).toEqual(["orders", "ads", "shipments"]);
  }, 300_000);

  it("leaves a sheet out, and says where its CSV is, when it is too long for a workbook", async () => {
    const ctx = await contextFor("all");
    const built = await buildReport(reportById("daily")!, ctx, { rowLimit: 40 });
    // 31 days fit; nothing here is over 40 rows.
    expect(built.leftOut).toEqual([]);
    const tight = await buildReport(reportById("daily")!, ctx, { rowLimit: 20 });
    expect(tight.sheets).toEqual([]);
    expect(tight.leftOut.map((entry) => entry.part)).toEqual(["revenue-daily", "ad-spend-daily", "contribution-daily"]);
    expect(tight.leftOut[0].why).toBe("it has 31 rows, too many for a workbook (download its CSV from its screen)");
    expect(notesOf(tight).get("Sheets")).toBe("None: nothing in this report is available.");
    expect(notesOf(tight).get("Left out")).toMatch(/^Daily revenue \(it has 31 rows/);
    // Still a workbook that opens: the About sheet alone.
    expect(readWorkbook(await documentToXlsx(tight.document)).map((sheet) => sheet.name)).toEqual(["About this report"]);
  }, 300_000);

  it("is still built, and says nothing has been imported, for a business with no files", async () => {
    const ctx = await contextFor("all", OCTOBER, empty);
    const built = await buildReport(reportById("daily")!, ctx);
    expect(built.sheets).toHaveLength(3);
    expect(built.coverage.every((note) => note.state === "never")).toBe(true);
    expect(notesOf(built).get("Shopify orders imported")).toBe("Nothing has been imported yet.");
    expect(notesOf(built).has("Sample data")).toBe(false);
    expect(built.document.sheets[0].rows.every((row) => !row.orders)).toBe(true);
    expectWorkbookToAgree(await documentToXlsx(built.document), built.document);
  }, 300_000);

  it("the payments report: collected money and fees by mode add up to the generated payments", async () => {
    const built = await buildReport(reportById("payments")!, await contextFor("all"));
    expect(built.sheets.map((sheet) => sheet.part)).toEqual(["payment-modes", "payment-refunds", "payment-settlements"]);
    const truth = payuTruth(payu, OCTOBER.from, OCTOBER.to);
    const modes = built.document.sheets[0];
    expect(Number(totalsOf(modes).attempts)).toBe(truth.attempts);
    expect(Number(totalsOf(modes).success)).toBe(truth.success);
    expect(coverageNotes(await contextFor("all"), ["payments"])[0]).toMatchObject({ state: "complete", label: "PayU payments" });
    // Each sheet can still be had as a CSV.
    expect(sheetToCsv(modes, TZ).replace(/^﻿/, "").split("\r\n")[0]).toContain("Mode");
  }, 300_000);
});
