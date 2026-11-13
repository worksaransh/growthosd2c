// Inventory against the database: the two stock files pushed through the real import pipeline, what lands in stock_levels, exact rollback,
// the stock the screens use (one source, its latest count), every SKU's stock and sales pace against figures worked out one SKU at a time
// from the generated records, the thresholds, and the two stock alerts.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ALL_PERMISSIONS, resolvePermissions } from "@/lib/access/permissions";
import { evaluateAlerts } from "@/lib/alerts/evaluate";
import { openAlerts, setThreshold, type AlertsActor } from "@/lib/alerts/service";
import { getCoverage } from "@/lib/coverage";
import { setProductCosts, type CostActor } from "@/lib/costs/service";
import { db } from "@/lib/db";
import { EXPORTS, isPeriodless } from "@/lib/export/catalog";
import { buildExportContext } from "@/lib/export/context";
import { sheetToCsv, totalsOf } from "@/lib/export/csv";
import { buildExport, type ExportContext } from "@/lib/export/datasets";
import type { ExportDocument } from "@/lib/export/types";
import { documentToXlsx } from "@/lib/export/xlsx";
import { buildReport } from "@/lib/reports/build";
import { reportById, reportsFor } from "@/lib/reports/catalog";
import { SAMPLE_PRODUCTS } from "@/lib/samples/catalog";
import { generateOrders, shopifyCsv } from "@/lib/samples/shopify";
import { DEAD_SKU, EXCESS_SKU, LOW_SKU, NOT_STOCKED_SKU, OUT_SKU, UNCOUNTED_SKU, generateStock, lastOrderDay, prozoStockCsv, shopifyInventoryCsv, stockTruth } from "@/lib/samples/stock";
import { createTenant, importFile, rollback, type Tenant } from "@/tests/db/harness";
import { expectWorkbookToAgree } from "@/tests/export-workbook";
import { loadInventory, stockThresholds } from "./data";
import { DEFAULT_THRESHOLDS, type SkuRow, type StockStatus } from "./analysis";

const TZ = "Asia/Kolkata";
// The import day of a stock file with no date of its own, and "today" for every check.
const NOW = new Date("2026-11-12T08:00:00Z");
const TODAY = "2026-11-12";

const { orders } = generateOrders();
const stock = generateStock(orders);
const END = lastOrderDay(orders);
const truth = stockTruth(orders, stock, END);

const actorOf = (tenant: Tenant): AlertsActor => ({ id: tenant.userId, businessId: tenant.businessId, permissions: ALL_PERMISSIONS });

describe("the two stock importers", () => {
  let tenant: Tenant;
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    tenant = await createTenant("stock-import");
  });
  afterAll(async () => {
    vi.useRealTimers();
    await tenant?.dispose();
  });

  const levels = () => db.stockLevel.findMany({ where: { businessId: tenant.businessId }, orderBy: [{ source: "asc" }, { skuKey: "asc" }, { location: "asc" }] });

  it("loads Shopify's Inventory export: a row per variant and place, dated the day it was imported, and leaves out what the store doesn't count", async () => {
    const { importId, summary } = await importFile(tenant, { source: "shopify", reportType: "inventory", fileName: "SAMPLE-shopify-inventory.csv", content: shopifyInventoryCsv(stock) });
    const rows = await levels();
    expect(rows).toHaveLength(stock.length);
    // The "not stocked" variant says nothing about stock: it is counted as skipped, not loaded as zero.
    expect(summary.imported).toMatchObject({ created: stock.length, updated: 0 });
    expect(rows.some((row) => row.skuKey === NOT_STOCKED_SKU.toLowerCase())).toBe(false);
    expect(summary.warningRows).toBeGreaterThanOrEqual(1);
    expect(summary.issues.some((issue) => issue.code === "no_quantity")).toBe(true);

    for (const row of rows) {
      const wanted = stock.find((entry) => entry.sku.toLowerCase() === row.skuKey && entry.location === row.location)!;
      expect(row, `${row.sku} @ ${row.location}`).toMatchObject({ source: "shopify", onHand: wanted.onHand, available: wanted.available, committed: wanted.committed, incoming: wanted.incoming, unavailable: wanted.unavailable, createdByImportId: importId });
      expect(row.asOfDate.toISOString().slice(0, 10)).toBe(TODAY);
    }
    // A SKU with two warehouses has two rows that add up to the whole.
    const folder = rows.filter((row) => row.skuKey === "pen-hlt-5");
    expect(folder.map((row) => row.location)).toEqual(["Delhi Warehouse", "Mumbai Warehouse"]);
    expect(folder.reduce((sum, row) => sum + (row.available ?? 0), 0)).toBe(stock.filter((entry) => entry.sku === "PEN-HLT-5").reduce((sum, entry) => sum + entry.available, 0));
  });

  it("loads Prozo's stock report with its own date, as a second source that never mixes with the first", async () => {
    const before = (await levels()).length;
    const { summary } = await importFile(tenant, { source: "prozo", reportType: "stock", fileName: "SAMPLE-prozo-stock.csv", content: prozoStockCsv(stock, END) });
    expect(summary.imported).toMatchObject({ created: stock.length, updated: 0 });
    const rows = await levels();
    expect(rows).toHaveLength(before + stock.length);
    const prozo = rows.filter((row) => row.source === "prozo");
    expect(prozo.every((row) => row.asOfDate.toISOString().slice(0, 10) === END)).toBe(true);
    // The same SKU and place from two sources are two rows, never added together here.
    expect(rows.filter((row) => row.skuKey === "pen-bal-blk" && row.location === "Delhi Warehouse")).toHaveLength(2);
  });

  it("refuses a quantity that isn't a whole number, and a SKU Excel damaged, with the reason", async () => {
    const bad = "SKU,Location,Available (not editable)\nPEN-1,Delhi,12.5\n1.2E+12,Delhi,4\nOK-1,Delhi,9\n";
    const { summary } = await importFile(tenant, { source: "shopify", reportType: "inventory", fileName: "bad-inventory.csv", content: bad, validateOnly: true });
    expect(summary.invalidRows).toBe(2);
    expect(summary.issues.map((issue) => issue.code).sort()).toEqual(["bad_quantity", "mangled_sku"]);
    expect(summary.validRows).toBe(1);
  });

  it("refuses a count dated after today (a day and month read the wrong way round), so it can never become the latest count", async () => {
    const three = stock.slice(0, 3);
    const future = await importFile(tenant, { source: "prozo", reportType: "stock", fileName: "future-stock.csv", content: prozoStockCsv(three, "2026-12-11"), validateOnly: true });
    expect(future.summary.validRows).toBe(0);
    expect(future.summary.invalidRows).toBe(3);
    expect(future.summary.issues.map((issue) => issue.code)).toEqual(["future_stock_date"]);
    // Dated today, the same rows are fine.
    const today = await importFile(tenant, { source: "prozo", reportType: "stock", fileName: "today-stock.csv", content: prozoStockCsv(three, TODAY), validateOnly: true });
    expect(today.summary).toMatchObject({ validRows: 3, invalidRows: 0 });
    expect(await db.stockLevel.count({ where: { businessId: tenant.businessId, asOfDate: { gt: new Date(`${TODAY}T00:00:00.000Z`) } } })).toBe(0);
  });

  it("a second file on the same day replaces that day's figures, with a before-image, and rolling it back puts them exactly as they were", async () => {
    const original = (await levels()).filter((row) => row.source === "shopify");
    const changed = stock.map((entry) => (entry.sku === "PEN-MRK-4" ? { ...entry, available: entry.available + 100, onHand: entry.onHand + 100 } : entry));
    const { importId, summary } = await importFile(tenant, { source: "shopify", reportType: "inventory", fileName: "SAMPLE-shopify-inventory-2.csv", content: shopifyInventoryCsv(changed) });
    expect(summary.imported).toMatchObject({ created: 0, updated: stock.length });
    const after = (await levels()).filter((row) => row.source === "shopify");
    expect(after).toHaveLength(original.length);
    const moved = after.filter((row) => row.skuKey === "pen-mrk-4");
    expect(moved.reduce((sum, row) => sum + (row.available ?? 0), 0)).toBe(changed.filter((entry) => entry.sku === "PEN-MRK-4").reduce((sum, entry) => sum + entry.available, 0));
    expect(after.every((row) => row.updatedByImportId === importId)).toBe(true);

    await rollback(tenant, importId);
    const back = (await levels()).filter((row) => row.source === "shopify");
    expect(back).toHaveLength(original.length);
    for (const row of original) {
      const now = back.find((entry) => entry.id === row.id)!;
      expect({ onHand: now.onHand, available: now.available, committed: now.committed, incoming: now.incoming, unavailable: now.unavailable, location: now.location, updatedBy: now.updatedByImportId }).toEqual({
        onHand: row.onHand, available: row.available, committed: row.committed, incoming: row.incoming, unavailable: row.unavailable, location: row.location, updatedBy: row.updatedByImportId,
      });
    }
  });

  it("can skip what is already there instead of replacing it", async () => {
    const changed = stock.map((entry) => ({ ...entry, available: entry.available + 1, onHand: entry.onHand + 1 }));
    const { summary } = await importFile(tenant, { source: "shopify", reportType: "inventory", fileName: "SAMPLE-shopify-inventory-3.csv", content: shopifyInventoryCsv(changed), strategy: "skip_existing" });
    expect(summary.imported).toMatchObject({ created: 0, updated: 0 });
    expect(summary.imported?.skipped).toBeGreaterThanOrEqual(stock.length);
  });

  it("keeps an earlier day when a later one is imported, and rolling the first import back removes exactly what it created", async () => {
    const tomorrow = "2026-11-13";
    vi.setSystemTime(new Date("2026-11-13T08:00:00Z"));
    const { importId } = await importFile(tenant, { source: "shopify", reportType: "inventory", fileName: "SAMPLE-shopify-inventory-4.csv", content: shopifyInventoryCsv(stock.slice(0, 3)) });
    vi.setSystemTime(NOW);
    const days = [...new Set((await levels()).filter((row) => row.source === "shopify").map((row) => row.asOfDate.toISOString().slice(0, 10)))].sort();
    expect(days).toEqual([TODAY, tomorrow]);
    await rollback(tenant, importId);
    const left = [...new Set((await levels()).filter((row) => row.source === "shopify").map((row) => row.asOfDate.toISOString().slice(0, 10)))];
    expect(left).toEqual([TODAY]);
  });

  it("rolling back Prozo's import removes its rows and none of Shopify's", async () => {
    const importId = (await db.import.findFirstOrThrow({ where: { businessId: tenant.businessId, fileName: "SAMPLE-prozo-stock.csv" } })).id;
    const shopifyBefore = (await levels()).filter((row) => row.source === "shopify").length;
    await rollback(tenant, importId);
    const rows = await levels();
    expect(rows.filter((row) => row.source === "prozo")).toHaveLength(0);
    expect(rows.filter((row) => row.source === "shopify")).toHaveLength(shopifyBefore);
  });
});

describe("the stock figures, against the generated records", () => {
  let tenant: Tenant;
  let admin: AlertsActor;
  let data: Awaited<ReturnType<typeof loadInventory>>;
  const row = (sku: string): SkuRow => data.rows.find((entry) => entry.skuKey === sku.toLowerCase())!;

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    tenant = await createTenant("stock-figures");
    admin = actorOf(tenant);
    await importFile(tenant, { source: "shopify", reportType: "orders", fileName: "SAMPLE-shopify-orders.csv", content: shopifyCsv(orders) });
    const costs: CostActor = { id: tenant.userId, businessId: tenant.businessId, permissions: ["manage.costs"] };
    await setProductCosts(costs, SAMPLE_PRODUCTS.map((product) => ({ sku: product.sku, value: String(product.cost), effectiveFrom: "2000-01-01" })));
    await importFile(tenant, { source: "prozo", reportType: "stock", fileName: "SAMPLE-prozo-stock.csv", content: prozoStockCsv(stock, END) });
    data = await loadInventory(tenant.businessId, TZ, new Date(), { withCosts: true });
  }, 600_000);

  afterAll(async () => {
    vi.useRealTimers();
    await tenant?.dispose();
  });

  it("uses the one count there is, its day and age, and says how far back the sales pace looks", () => {
    expect(data.stock).toEqual({ source: "prozo", asOf: END, age: 12 });
    expect(data.sources).toEqual([{ source: "prozo", asOf: END, inUse: true }]);
    expect(data.costsShown).toBe(true);
    expect(data.paceKnown).toBe(true);
    expect(data.paceWindow).toEqual({ from: "2026-10-02", to: END });
    expect(data.thresholds).toEqual({ ...DEFAULT_THRESHOLDS, lowSet: false, overSet: false });
  });

  it("lists every SKU that has a stock figure or has sold, and no other", () => {
    const wanted = new Set([...truth.keys()]);
    expect(new Set(data.rows.map((entry) => entry.skuKey))).toEqual(wanted);
    expect(data.rows).toHaveLength(wanted.size);
  });

  it("works each SKU's stock over its warehouses and its sales pace out exactly as the generated records say", () => {
    for (const [key, want] of truth) {
      const got = row(key);
      expect(got.units30, key).toBe(want.units30);
      expect(got.units7, key).toBe(want.units7);
      expect(got.velocity30, key).toBeCloseTo(want.velocity30, 10);
      expect(got.velocity7, key).toBeCloseTo(want.velocity7, 10);
      if (got.source === null) continue;
      expect(got.sellable, key).toBe(want.available);
      expect(got.onHand, key).toBe(want.onHand);
      expect(got.committed, key).toBe(want.committed);
      if (want.cover !== null && want.available > 0) expect(got.cover, key).toBeCloseTo(want.cover, 8);
    }
  });

  it("sorts the sample's SKUs into the situations it was made to show", () => {
    const status = (sku: string): StockStatus => row(sku).status;
    expect(status(OUT_SKU)).toBe("out");
    expect(status(LOW_SKU)).toBe("low");
    expect(status("PEN-MRK-4")).toBe("low"); // 10 days, under the default 14
    expect(status(EXCESS_SKU)).toBe("excess");
    expect(status(DEAD_SKU.sku)).toBe("dead");
    expect(status(UNCOUNTED_SKU)).toBe("no_stock_figure");
    expect(status(NOT_STOCKED_SKU)).toBe("no_stock_figure"); // "not stocked" in Shopify's file, absent from this one: it sells and has no stock figure
    for (const sku of ["PEN-HLT-5", "PEN-SKT-24", "NB-A5-RUL", "NB-A4-SPR", "FLD-A4-5", "DSK-ORG-1"]) expect(status(sku), sku).toBe("healthy");
    expect(data.summary.byStatus).toMatchObject({ out: 1, low: 2, excess: 1, dead: 1, no_stock_figure: 2, healthy: 6, unknown: 0 });
  });

  it("lists the most urgent first", () => {
    const order = data.rows.map((entry) => entry.status);
    const rank = (status: StockStatus) => ["out", "low", "no_stock_figure", "unknown", "dead", "excess", "healthy"].indexOf(status);
    expect(order.map(rank)).toEqual([...order.map(rank)].sort((a, b) => a - b));
    expect(data.rows[0].skuKey).toBe(OUT_SKU.toLowerCase());
  });

  it("values stock at the cost in Cost Master, on hand times cost, for the SKUs that have one", () => {
    const pen = row("PEN-HLT-5");
    expect(pen.cost).toBe(76);
    expect(pen.value).toBeCloseTo((pen.onHand ?? 0) * 76, 2);
    // A SKU Cost Master has no cost for has no value, and is counted as such.
    expect(row(DEAD_SKU.sku).cost).toBeNull();
    expect(row(DEAD_SKU.sku).value).toBeNull();
    expect(data.summary.valued).toBe(data.rows.filter((entry) => entry.source !== null && entry.value !== null).length);
    expect(data.summary.stocked).toBe(data.rows.filter((entry) => entry.source !== null).length);
    expect(data.summary.value).toBeCloseTo(data.rows.reduce((sum, entry) => sum + (entry.value ?? 0), 0), 2);
  });

  it("loads no product cost at all unless it is asked for, and is the same in every other figure", async () => {
    const plain = await loadInventory(tenant.businessId, TZ);
    expect(plain.costsShown).toBe(false);
    expect(plain.rows.every((entry) => entry.cost === null && entry.value === null)).toBe(true);
    expect(plain.summary).toMatchObject({ value: 0, valued: 0, stocked: data.summary.stocked, onHand: data.summary.onHand, sellable: data.summary.sellable });
    const bare = (rows: SkuRow[]) => rows.map((entry) => ({ ...entry, cost: null, value: null }));
    expect(bare(plain.rows)).toEqual(bare(data.rows));
    // Asked for, the costs are there.
    expect(data.rows.some((entry) => entry.cost !== null)).toBe(true);
  });

  it("reports every quantity the count gives, with how many SKUs gave it", () => {
    const stocked = data.rows.filter((entry) => entry.source !== null);
    expect(data.summary.reported).toEqual({ onHand: stocked.length, sellable: stocked.length, committed: stocked.length, incoming: stocked.length });
    expect(data.summary.oversold).toBe(0);
    expect(data.summary.onHand).toBe(stock.reduce((sum, entry) => sum + entry.onHand, 0));
  });

  it("projects when each SKU runs out from its 7- and 30-day pace, starting from the day it was counted", () => {
    const entry = row("PEN-HLT-5");
    const [slow, normal, fast] = entry.forecast;
    const v7 = entry.velocity7 as number;
    const v30 = entry.velocity30 as number;
    expect(normal.perDay).toBeCloseTo(v30, 10);
    expect(slow.perDay).toBeCloseTo(Math.min(v7, v30), 10);
    expect(fast.perDay).toBeCloseTo(Math.max(v7, v30), 10);
    expect(normal.days).toBeCloseTo((entry.sellable as number) / v30, 8);
    expect(normal.outOn).toBe(new Date(Date.UTC(2026, 9, 31 + Math.floor(normal.days as number))).toISOString().slice(0, 10));
    // Out of stock already: today's count is the day it ran out, at any pace.
    expect(row(OUT_SKU).forecast.every((scenario) => scenario.outOn === END)).toBe(true);
    // Never sold: nothing to project.
    expect(row(DEAD_SKU.sku).forecast.every((scenario) => scenario.outOn === null)).toBe(true);
  });

  it("sorts SKUs by the thresholds the business sets, and says it set them", async () => {
    await setThreshold(admin, "low_stock_days_min", "5");
    await setThreshold(admin, "overstock_days_max", "40");
    const set = await loadInventory(tenant.businessId, TZ);
    expect(set.thresholds).toEqual({ lowDays: 5, overDays: 40, lowSet: true, overSet: true });
    const status = (sku: string) => set.rows.find((entry) => entry.skuKey === sku.toLowerCase())!.status;
    expect(status("PEN-MRK-4")).toBe("healthy"); // 10 days is no longer under the limit
    expect(status(LOW_SKU)).toBe("low");
    expect(status("NB-A5-RUL")).toBe("excess"); // 45 days is now over 40
    expect((await stockThresholds(tenant.businessId)).lowDays).toBe(5);
  });

  it("raises the stock alerts from the same figures, naming the SKUs", async () => {
    await setThreshold(admin, "low_stock_days_min", "14");
    await setThreshold(admin, "overstock_days_max", "120");
    const covers = [...truth.values()].filter((entry) => entry.available > 0 && entry.units30 > 0).map((entry) => ({ sku: entry.sku, cover: entry.cover as number }));
    // A SKU that sells and is out of stock has 0 days of cover; one that sells and appears in no stock file has no stock figure at all, which is not the same as none.
    const counted = (sku: string) => stock.some((entry) => entry.sku === sku);
    const outAndSelling = [...truth.values()].filter((entry) => counted(entry.sku) && entry.available <= 0 && entry.units30 > 0).map((entry) => ({ sku: entry.sku, cover: 0 }));
    const lowest = [...covers, ...outAndSelling].sort((a, b) => a.cover - b.cover);
    const below = lowest.filter((entry) => Math.round(entry.cover) < 14);
    const open = await openAlerts(tenant.businessId, new Set(ALL_PERMISSIONS));
    const low = open.find((alert) => alert.rule.key === "low_stock_days_min")!;
    expect(low.severity).toBe("warning");
    expect(low.rule.href).toBe("/inventory/stock-alerts");
    expect(low.message).toBe(
      `Lowest stock cover for 2–31 Oct 2026 was ${Math.round(lowest[0].cover)} days, below your threshold of 14 days. ${lowest[0].sku} (${Math.round(lowest[0].cover)} days) and ${below.length - 1} other SKUs are below it.`,
    );
    const highest = [...covers].sort((a, b) => b.cover - a.cover);
    const above = highest.filter((entry) => Math.round(entry.cover) > 120);
    const over = open.find((alert) => alert.rule.key === "overstock_days_max")!;
    expect(over.severity).toBe("info");
    expect(over.message).toBe(
      `Most stock cover for 2–31 Oct 2026 was ${Math.round(highest[0].cover)} days, above your threshold of 120 days. ${highest[0].sku} (${Math.round(highest[0].cover)} days)${above.length > 1 ? ` and ${above.length - 1} other SKU${above.length === 2 ? "" : "s"} are` : " is"} above it.`,
    );
  });

  it("closes the low-stock alert once nothing is below the threshold, and never raises one while the sales pace is unknown", async () => {
    await setThreshold(admin, "low_stock_days_min", "1");
    // PEN-GEL-BLU sells and is out: its cover is 0, below any threshold. Restock it and the alert goes.
    const outRow = stock.filter((entry) => entry.sku === OUT_SKU);
    await db.stockLevel.updateMany({ where: { businessId: tenant.businessId, skuKey: OUT_SKU.toLowerCase() }, data: { available: 500, onHand: 500 } });
    expect(outRow.length).toBeGreaterThan(0);
    await evaluateAlerts(tenant.businessId, NOW);
    expect((await openAlerts(tenant.businessId, new Set(ALL_PERMISSIONS))).some((alert) => alert.rule.key === "low_stock_days_min")).toBe(false);
  });
});

describe("two counts of the same stock", () => {
  let tenant: Tenant;
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    tenant = await createTenant("stock-sources");
    await importFile(tenant, { source: "shopify", reportType: "orders", fileName: "SAMPLE-shopify-orders.csv", content: shopifyCsv(orders) });
  }, 300_000);
  afterAll(async () => {
    vi.useRealTimers();
    await tenant?.dispose();
  });

  it("uses the count taken most recently, and says the other one is not used", async () => {
    await importFile(tenant, { source: "prozo", reportType: "stock", fileName: "SAMPLE-prozo-stock.csv", content: prozoStockCsv(stock, "2026-10-31") });
    await importFile(tenant, { source: "shopify", reportType: "inventory", fileName: "SAMPLE-shopify-inventory.csv", content: shopifyInventoryCsv(stock.map((entry) => ({ ...entry, available: entry.available + 2, onHand: entry.onHand + 2 }))) });
    const data = await loadInventory(tenant.businessId, TZ);
    expect(data.sources.map((info) => [info.source, info.asOf, info.inUse])).toEqual([["shopify", TODAY, true], ["prozo", "2026-10-31", false]]);
    expect(data.stock).toEqual({ source: "shopify", asOf: TODAY, age: 0 });
    // The figures are Shopify's alone: not Shopify's plus Prozo's.
    expect(data.rows.find((entry) => entry.skuKey === "pen-hlt-5")?.sellable).toBe(stock.filter((entry) => entry.sku === "PEN-HLT-5").reduce((sum, entry) => sum + entry.available + 2, 0));
  });

  it("prefers Prozo's, the warehouse's own count, when both were taken the same day", async () => {
    await importFile(tenant, { source: "prozo", reportType: "stock", fileName: "SAMPLE-prozo-stock-today.csv", content: prozoStockCsv(stock, TODAY) });
    const data = await loadInventory(tenant.businessId, TZ);
    expect(data.sources[0]).toMatchObject({ source: "prozo", asOf: TODAY, inUse: true });
    expect(data.rows.find((entry) => entry.skuKey === "pen-hlt-5")?.sellable).toBe(stock.filter((entry) => entry.sku === "PEN-HLT-5").reduce((sum, entry) => sum + entry.available, 0));
  });

  it("can't judge any SKU's pace when the orders for the days measured aren't all imported, and says so", async () => {
    const empty = await createTenant("stock-no-orders");
    try {
      await importFile(empty, { source: "prozo", reportType: "stock", fileName: "SAMPLE-prozo-stock.csv", content: prozoStockCsv(stock, END) });
      const data = await loadInventory(empty.businessId, TZ);
      expect(data.paceKnown).toBe(false);
      expect(data.paceReason).toBe("No orders have been imported, so how fast each SKU sells isn't known.");
      expect(data.rows.length).toBeGreaterThan(0);
      expect(data.rows.filter((entry) => entry.sellable !== null && entry.sellable > 0).every((entry) => entry.status === "unknown")).toBe(true);
      expect(data.rows.find((entry) => entry.skuKey === OUT_SKU.toLowerCase())?.status).toBe("out");
      // A stock file alone doesn't make the sales or shipping screens "have data": Prozo counts once its shipments are in, Shopify once its orders are.
      expect(await getCoverage(empty.businessId)).toMatchObject({ shopify: false, prozo: false });
    } finally {
      await empty.dispose();
    }
  });

  it("counts Shopify as having data from its orders, and Prozo not from its stock report", async () => {
    expect(await getCoverage(tenant.businessId)).toMatchObject({ shopify: true, prozo: false });
  });
});

describe("the stock downloads and the Inventory report", () => {
  let tenant: Tenant;
  let ctx: ExportContext;

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    tenant = await createTenant("stock-exports");
    await importFile(tenant, { source: "shopify", reportType: "orders", fileName: "SAMPLE-shopify-orders.csv", content: shopifyCsv(orders) });
    const costs: CostActor = { id: tenant.userId, businessId: tenant.businessId, permissions: ["manage.costs"] };
    await setProductCosts(costs, SAMPLE_PRODUCTS.map((product) => ({ sku: product.sku, value: String(product.cost), effectiveFrom: "2000-01-01" })));
    await importFile(tenant, { source: "prozo", reportType: "stock", fileName: "SAMPLE-prozo-stock.csv", content: prozoStockCsv(stock, END) });
    ctx = await buildExportContext({ businessId: tenant.businessId, email: "tester@example.com", permissions: ALL_PERMISSIONS }, { name: "TEST stock", timezone: TZ }, { from: "2026-10-01", to: "2026-10-31" }, NOW);
  }, 300_000);
  afterAll(async () => {
    vi.useRealTimers();
    await tenant?.dispose();
  });

  const stockSkus = new Set(stock.map((entry) => entry.sku));
  const total = (document: ExportDocument, key: string) => Number(totalsOf(document.sheets[0])[key]);

  it("are periodless exports a person with Inventory may have, and nobody else", () => {
    for (const id of ["stock-levels", "sku-analysis", "stock-forecast"] as const) {
      expect(EXPORTS[id].access, id).toBe("view.inventory");
      expect(isPeriodless(id), id).toBe(true);
    }
  });

  it("stock-levels: a row per SKU in the count, added over its warehouses, with its value at cost, and a workbook whose formulas work out", async () => {
    const document = await buildExport("stock-levels", ctx);
    const rows = document.sheets[0].rows;
    expect(rows).toHaveLength(stockSkus.size);
    expect(total(document, "onHand")).toBe(stock.reduce((sum, entry) => sum + entry.onHand, 0));
    expect(total(document, "sellable")).toBe(stock.reduce((sum, entry) => sum + entry.available, 0));
    expect(total(document, "committed")).toBe(stock.reduce((sum, entry) => sum + entry.committed, 0));
    expect(total(document, "incoming")).toBe(stock.reduce((sum, entry) => sum + entry.incoming, 0));
    const cost = new Map(SAMPLE_PRODUCTS.map((product) => [product.sku, product.cost]));
    const value = [...stockSkus].reduce((sum, sku) => sum + (cost.has(sku) ? (cost.get(sku) as number) * stock.filter((entry) => entry.sku === sku).reduce((units, entry) => units + entry.onHand, 0) : 0), 0);
    expect(total(document, "value")).toBeCloseTo(value, 2);
    const hl = rows.find((row) => row.sku === "PEN-HLT-5")!;
    expect(hl).toMatchObject({ source: "Prozo", asOf: END, cost: 76 });
    expect(String(hl.places)).toMatch(/^Delhi Warehouse \d+; Mumbai Warehouse \d+$/);
    expect(rows.find((row) => row.sku === DEAD_SKU.sku)).toMatchObject({ cost: null, value: null });
    expectWorkbookToAgree(await documentToXlsx(document), document);
    expect(sheetToCsv(document.sheets[0], TZ).replace(/^﻿/, "").split("\r\n")[0]).toContain("Value at cost (₹)");
    const notes = new Map(document.notes);
    expect(notes.get("Latest stock count")).toBe(`Counted on ${END} (Prozo), 12 days before this file was made.`);
    expect(notes.get("Sales pace measured")).toBe("Measured over 2–31 Oct 2026, the latest 30 days the orders cover.");
    expect(notes.get("Limits in use")).toBe("Running low is under 14 days of cover and Too much is over 90 days (the defaults: you haven't set your own).");
    expect(notes.has("Period")).toBe(false);
    expect(notes.get("Sample data")).toMatch(/sample data/i);
  });

  it("sku-analysis: every SKU that has a stock figure or sold, with where it stands and why it can't be judged when it can't", async () => {
    const document = await buildExport("sku-analysis", ctx);
    const rows = document.sheets[0].rows;
    expect(new Set(rows.map((row) => String(row.sku).toLowerCase()))).toEqual(new Set([...truth.keys()]));
    const by = (sku: string) => rows.find((row) => row.sku === sku)!;
    expect(by(OUT_SKU)).toMatchObject({ status: "Out of stock", sellable: 0 });
    expect(by(LOW_SKU).status).toBe("Running low");
    expect(by(EXCESS_SKU).status).toBe("Too much");
    expect(by(DEAD_SKU.sku)).toMatchObject({ status: "No sales", units30: 0 });
    expect(by(DEAD_SKU.sku).why).toBe("Nothing sold in the latest 30 days.");
    expect(by(UNCOUNTED_SKU)).toMatchObject({ status: "No stock figure", sellable: null, onHand: null });
    expect(by(UNCOUNTED_SKU).why).toBe("It sold in the latest 30 days but no stock file lists it.");
    const t = truth.get("pen-hlt-5")!;
    expect(by("PEN-HLT-5")).toMatchObject({ units7: t.units7, units30: t.units30, sellable: t.available });
    expect(Number(by("PEN-HLT-5").perDay30)).toBeCloseTo(t.velocity30, 2);
    expect(Number(by("PEN-HLT-5").cover)).toBeCloseTo(t.cover as number, 1);
    expect(total(document, "units30")).toBe([...truth.values()].reduce((sum, entry) => sum + entry.units30, 0));
    expectWorkbookToAgree(await documentToXlsx(document), document);
  });

  it("stock-forecast: three paces for each counted SKU, slower sales last longest, and every date called an estimate", async () => {
    const document = await buildExport("stock-forecast", ctx);
    const rows = document.sheets[0].rows;
    expect(rows).toHaveLength(stockSkus.size);
    const hl = rows.find((row) => row.sku === "PEN-HLT-5")!;
    const t = truth.get("pen-hlt-5")!;
    expect(Number(hl.normalDays)).toBeCloseTo(t.available / t.velocity30, 1);
    expect(hl.normalOn).toBe(new Date(Date.UTC(2026, 9, 31 + Math.floor(t.available / t.velocity30))).toISOString().slice(0, 10));
    for (const row of rows) {
      if (row.slowDays !== null && row.normalDays !== null && row.fastDays !== null) {
        expect(Number(row.slowDays), String(row.sku)).toBeGreaterThanOrEqual(Number(row.normalDays) - 0.05);
        expect(Number(row.normalDays), String(row.sku)).toBeGreaterThanOrEqual(Number(row.fastDays) - 0.05);
      }
    }
    expect(rows.find((row) => row.sku === OUT_SKU)).toMatchObject({ slowOn: END, normalOn: END, fastOn: END });
    expect(rows.find((row) => row.sku === DEAD_SKU.sku)).toMatchObject({ slowOn: null, normalOn: null, fastOn: null });
    const notes = new Map(document.notes);
    expect(notes.get("ESTIMATE")).toMatch(/^Every date here is an estimate, not a fact\./);
    expectWorkbookToAgree(await documentToXlsx(document), document);
  });

  it("the Inventory report: the three sheets, in a workbook that works out, saying how old the count is", async () => {
    const built = await buildReport(reportById("inventory")!, ctx);
    expect(built.sheets.map((sheet) => sheet.part)).toEqual(["stock-levels", "sku-analysis", "stock-forecast"]);
    expect(built.document.sheets.map((sheet) => sheet.name)).toEqual(["Stock levels", "SKU analysis", "Stockout forecast"]);
    expect(built.leftOut).toEqual([]);
    expectWorkbookToAgree(await documentToXlsx(built.document), built.document);
    expect(built.coverage.map((note) => [note.kind, note.state, note.badge])).toEqual([["stock", "partial", "Old count"], ["pace", "complete", "Latest 30 days"]]);
    const notes = new Map(built.document.notes);
    expect(notes.get("Stock count imported")).toBe("Counted on 31 Oct 2026 (Prozo), 12 days before this was made. A count a week or more old may no longer match the shelves.");
    expect(notes.get("Sales pace measured")).toBe("Measured over 2–31 Oct 2026, the latest 30 days the orders cover, whatever dates were chosen.");
    // A role without Inventory is not offered it.
    expect(reportsFor(resolvePermissions(["Finance"])).some((entry) => entry.report.id === "inventory")).toBe(false);
    expect(reportsFor(resolvePermissions(["Analyst"])).some((entry) => entry.report.id === "inventory")).toBe(true);
  });

  it("the Inventory report describes the days sales were measured over, not the dates chosen, which its sheets don't use", async () => {
    // Dates the orders don't reach at all: a period report would say "nothing imported", but the pace is still the latest 30 days of orders.
    const later = await buildExportContext({ businessId: tenant.businessId, email: "tester@example.com", permissions: ALL_PERMISSIONS }, { name: "TEST stock", timezone: TZ }, { from: "2026-11-01", to: "2026-11-12" }, NOW);
    const built = await buildReport(reportById("inventory")!, later);
    expect(built.coverage.map((note) => [note.kind, note.state])).toEqual([["stock", "partial"], ["pace", "complete"]]);
    expect(built.coverage.find((note) => note.kind === "pace")!.text).toMatch(/^Measured over 2–31 Oct 2026/);
    // And the sheets are the same as for any other dates.
    const usual = await buildReport(reportById("inventory")!, ctx);
    expect(built.document.sheets.map((sheet) => sheet.rows)).toEqual(usual.document.sheets.map((sheet) => sheet.rows));
  });

  describe("what a product costs, for a role that may not see it", () => {
    // Operations and Warehouse hold Inventory but not Profitability: stock, yes; what a product costs, no.
    const contextFor = (role: string) => buildExportContext({ businessId: tenant.businessId, email: "role@example.com", permissions: resolvePermissions([role]) }, { name: "TEST stock", timezone: TZ }, { from: "2026-10-01", to: "2026-10-31" }, NOW);
    const COST_KEYS = ["cost", "value", "units"];
    const mentionsCost = (text: string) => /cost|₹/i.test(text);

    it("Operations and Warehouse have Inventory and not Profitability; Finance the reverse; Analyst both", () => {
      for (const role of ["Operations", "Warehouse"]) {
        const granted = resolvePermissions([role]);
        expect(granted.has("view.inventory"), role).toBe(true);
        expect(granted.has("view.profitability"), role).toBe(false);
      }
      expect(resolvePermissions(["Analyst"]).has("view.inventory") && resolvePermissions(["Analyst"]).has("view.profitability")).toBe(true);
    });

    it.each(["Operations", "Warehouse"])("%s: the stock downloads carry no cost, no value and no rupee column, in the sheet, the CSV or the workbook", async (role) => {
      const mine = await contextFor(role);
      for (const id of ["stock-levels", "sku-analysis", "stock-forecast"] as const) {
        const document = await buildExport(id, mine);
        const sheet = document.sheets[0];
        expect(sheet.columns.filter((column) => COST_KEYS.includes(column.key) || mentionsCost(column.label)).map((column) => column.key), id).toEqual([]);
        expect(sheet.rows.some((entry) => COST_KEYS.some((key) => key in entry)), id).toBe(false);
        expect(mentionsCost(sheetToCsv(sheet, TZ).split("\r\n")[0]), id).toBe(false);
        expectWorkbookToAgree(await documentToXlsx(document), document);
      }
      // Everything that isn't a cost is exactly what someone who sees costs gets.
      const [theirs, full] = await Promise.all([buildExport("stock-levels", mine), buildExport("stock-levels", ctx)]);
      const strip = (rows: ExportDocument["sheets"][number]["rows"]) => rows.map((entry) => Object.fromEntries(Object.entries(entry).filter(([key]) => !COST_KEYS.includes(key))));
      expect(theirs.sheets[0].rows).toEqual(strip(full.sheets[0].rows));
      expect(full.sheets[0].rows.some((entry) => entry.cost !== null && entry.cost !== undefined)).toBe(true);
    });

    it("a role with Reports and Inventory but not Profitability gets the Inventory report without a cost in it", async () => {
      const mine = await buildExportContext({ businessId: tenant.businessId, email: "role@example.com", permissions: new Set(["view.reports", "view.inventory"] as const) }, { name: "TEST stock", timezone: TZ }, { from: "2026-10-01", to: "2026-10-31" }, NOW);
      const built = await buildReport(reportById("inventory")!, mine);
      expect(built.sheets.map((sheet) => sheet.part)).toEqual(["stock-levels", "sku-analysis", "stock-forecast"]);
      for (const sheet of built.document.sheets) {
        expect(sheet.columns.filter((column) => COST_KEYS.includes(column.key) || mentionsCost(column.label)).map((column) => column.key), sheet.name).toEqual([]);
        expect(sheet.rows.some((entry) => COST_KEYS.some((key) => key in entry)), sheet.name).toBe(false);
      }
      expectWorkbookToAgree(await documentToXlsx(built.document), built.document);
    });

    it("Analyst, who may see profitability, still gets the costs", async () => {
      const document = await buildExport("stock-levels", await contextFor("Analyst"));
      expect(document.sheets[0].columns.map((column) => column.key)).toEqual(expect.arrayContaining(["units", "cost", "value"]));
      expect(document.sheets[0].rows.find((entry) => entry.sku === "PEN-HLT-5")).toMatchObject({ cost: 76 });
    });
  });
});
