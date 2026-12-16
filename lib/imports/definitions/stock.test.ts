import { parse } from "csv-parse/sync";
import { describe, expect, it } from "vitest";
import { PROZO_STOCK_HEADERS, SHOPIFY_INVENTORY_HEADERS, DEAD_SKU, NOT_STOCKED_SKU, generateStock, lastOrderDay, prozoStockCsv, shopifyInventoryCsv } from "@/lib/samples/stock";
import { generateOrders } from "@/lib/samples/shopify";
import { inferColumns } from "../infer";
import { suggestMapping } from "../mapping";
import type { MappedRecord, NormalizeRow } from "../types";
import { PROZO_STOCK, PROZO_STOCK_FIELDS, SHOPIFY_INVENTORY, SHOPIFY_INVENTORY_FIELDS, buildStockDrafts, checkStockRow, parseQuantity, skuKeyOf } from "./stock";

const table = (text: string): string[][] => parse(text, { skip_empty_lines: true, relax_column_count: true }) as string[][];
const row = (rowNumber: number, record: Partial<MappedRecord>): NormalizeRow => ({
  rowNumber,
  record: { sku: null, title: null, location: null, on_hand: null, available: null, committed: null, incoming: null, unavailable: null, as_of: null, ...record },
});

describe("reading a quantity", () => {
  it("reads whole numbers however a spreadsheet wrote them", () => {
    expect(parseQuantity(12)).toEqual({ kind: "number", value: 12 });
    expect(parseQuantity("12")).toEqual({ kind: "number", value: 12 });
    expect(parseQuantity(" 1,234 ")).toEqual({ kind: "number", value: 1234 });
    expect(parseQuantity("12.0")).toEqual({ kind: "number", value: 12 });
    expect(parseQuantity("-5")).toEqual({ kind: "number", value: -5 });
    expect(parseQuantity("+7")).toEqual({ kind: "number", value: 7 });
    expect(parseQuantity("0")).toEqual({ kind: "number", value: 0 });
  });

  it("says nothing for a blank cell, and says not tracked for what a store writes for a variant it doesn't count", () => {
    for (const blank of [null, undefined, "", "   "]) expect(parseQuantity(blank)).toEqual({ kind: "blank" });
    for (const text of ["not stocked", "Not Stocked", "not tracked", "N/A", "n/a", "NA", "-", "—"]) expect(parseQuantity(text), text).toEqual({ kind: "not_tracked" });
  });

  it("refuses a fraction of a unit, words, a date, and a number too big to be a count", () => {
    for (const bad of ["12.5", "twelve", "1e3", "12 units", "0x10", "--3"]) expect(parseQuantity(bad).kind, bad).toBe("invalid");
    expect(parseQuantity(2.5).kind).toBe("invalid");
    expect(parseQuantity({ date: "2026-10-31" }).kind).toBe("invalid");
    expect(parseQuantity(true).kind).toBe("invalid");
    expect(parseQuantity("3000000000").kind).toBe("invalid");
  });

  it("takes up to a hundred million units, and refuses anything bigger as a barcode or a phone number in the wrong column", () => {
    expect(parseQuantity(100_000_000)).toEqual({ kind: "number", value: 100_000_000 });
    expect(parseQuantity("100,000,000")).toEqual({ kind: "number", value: 100_000_000 });
    expect(parseQuantity(-100_000_000)).toEqual({ kind: "number", value: -100_000_000 });
    for (const big of [100_000_001, "100000001", "8901234567890", "9876543210", 1_200_000_000, -100_000_001]) expect(parseQuantity(big).kind, String(big)).toBe("invalid");
  });
});

describe("column mapping for the two stock files", () => {
  it("reads Shopify's own Inventory column names", () => {
    const [headers, first] = table(shopifyInventoryCsv(generateStock(generateOrders().orders)));
    expect(headers).toEqual([...SHOPIFY_INVENTORY_HEADERS]);
    const { map } = suggestMapping(SHOPIFY_INVENTORY, inferColumns(headers, [first]));
    expect(map.sku).toBe("SKU");
    expect(map.title).toBe("Title");
    expect(map.location).toBe("Location");
    expect(map.available).toBe("Available (not editable)");
    expect(map.committed).toBe("Committed (not editable)");
    expect(map.unavailable).toBe("Unavailable (not editable)");
    expect(map.incoming).toBe("Incoming (not editable)");
    // The current count, not the blank "On hand (new)" column Shopify offers for editing.
    expect(map.on_hand).toBe("On hand (current)");
  });

  it("reads the stock report's best-guess column names, including its date", () => {
    const orders = generateOrders().orders;
    const [headers, first] = table(prozoStockCsv(generateStock(orders), lastOrderDay(orders)));
    expect(headers).toEqual([...PROZO_STOCK_HEADERS]);
    const { map } = suggestMapping(PROZO_STOCK, inferColumns(headers, [first]));
    expect(map).toMatchObject({
      sku: "SKU Code",
      title: "Product Name",
      location: "Warehouse",
      on_hand: "Total Quantity",
      available: "Available Quantity",
      committed: "Reserved Quantity",
      unavailable: "Damaged Quantity",
      incoming: "Inbound Quantity",
      as_of: "Snapshot Date",
    });
  });

  it("needs a SKU and a quantity on every row", () => {
    expect(SHOPIFY_INVENTORY_FIELDS.filter((field) => field.required).map((field) => field.key)).toEqual(["sku", "available"]);
    expect(PROZO_STOCK_FIELDS.filter((field) => field.required).map((field) => field.key)).toEqual(["sku", "on_hand"]);
  });

  it("are the Shopify inventory and Prozo stock reports, each with a loader and a rollback", () => {
    expect(SHOPIFY_INVENTORY).toMatchObject({ source: "shopify", reportType: "inventory" });
    expect(PROZO_STOCK).toMatchObject({ source: "prozo", reportType: "stock", dateField: "as_of" });
    for (const definition of [SHOPIFY_INVENTORY, PROZO_STOCK]) {
      expect(definition.normalize).toBeTypeOf("function");
      expect(definition.rollback).toBeTypeOf("function");
      expect(definition.checkRecord).toBeTypeOf("function");
    }
  });
});

describe("checking a stock row", () => {
  it("accepts a row with a SKU and quantities", () => {
    expect(checkStockRow({ sku: "PEN-1", available: "10", committed: "2", on_hand: "12" })).toEqual([]);
    expect(checkStockRow({ sku: "PEN-1", available: 0 })).toEqual([]);
  });

  it("refuses a SKU Excel has turned into scientific notation", () => {
    for (const sku of ["1.23E+12", "5E+5"]) {
      const issues = checkStockRow({ sku, available: "3" });
      expect(issues.find((issue) => issue.code === "mangled_sku")?.severity, sku).toBe("error");
    }
    expect(checkStockRow({ sku: "1E5-BLUE", available: "3" })).toEqual([]);
  });

  it("refuses a quantity that is not a whole number, naming the field and what was written", () => {
    const issues = checkStockRow({ sku: "PEN-1", available: "12.5", on_hand: "lots" });
    expect(issues.map((issue) => [issue.code, issue.severity, issue.field])).toEqual([
      ["bad_quantity", "error", "on_hand"],
      ["bad_quantity", "error", "available"],
    ]);
    expect(issues.find((issue) => issue.field === "available")?.message).toBe('Available must be a whole number of units, not "12.5".');
  });

  it("warns about a negative count, which Shopify allows, and loads it as written", () => {
    expect(checkStockRow({ sku: "PEN-1", available: "-4" }).map((issue) => [issue.code, issue.severity])).toEqual([["negative_stock", "warning"]]);
  });

  it("warns that a row with no quantity at all (a variant the store doesn't count) says nothing and is left out", () => {
    const issues = checkStockRow({ sku: "PEN-1", available: "not stocked", on_hand: "not stocked", committed: null });
    expect(issues.map((issue) => [issue.code, issue.severity])).toEqual([["no_quantity", "warning"]]);
    // A row that is wrong already doesn't also say it is empty.
    expect(checkStockRow({ sku: "PEN-1", available: "abc" }).map((issue) => issue.code)).toEqual(["bad_quantity"]);
  });

  it("refuses a count dated after today, which would hide every real count after it; today and earlier are fine", () => {
    const today = { today: "2026-11-12" };
    const issues = checkStockRow({ sku: "PEN-1", available: "5", as_of: { date: "2026-12-11" } }, today);
    expect(issues.map((issue) => [issue.code, issue.severity, issue.field, issue.value])).toEqual([["future_stock_date", "error", "as_of", "2026-12-11"]]);
    expect(issues[0].message).toMatch(/after today/);
    expect(checkStockRow({ sku: "PEN-1", available: "5", as_of: { date: "2026-11-13" } }, today).map((issue) => issue.code)).toEqual(["future_stock_date"]);
    expect(checkStockRow({ sku: "PEN-1", available: "5", as_of: { date: "2026-11-12" } }, today)).toEqual([]);
    expect(checkStockRow({ sku: "PEN-1", available: "5", as_of: { date: "2026-10-31" } }, today)).toEqual([]);
    // A file with no date column has nothing to check.
    expect(checkStockRow({ sku: "PEN-1", available: "5", as_of: null }, today)).toEqual([]);
  });
});

describe("turning rows into stock to load", () => {
  const TODAY = "2026-11-12";

  it("makes one draft per SKU, place and day, dated today unless the row has its own date, and keeps what the file didn't say as null", () => {
    const { drafts, problems, notTracked } = buildStockDrafts(
      [
        row(2, { sku: "PEN-1", title: "Pen", location: "Delhi Warehouse", available: "10", committed: "2", on_hand: "12" }),
        row(3, { sku: "'0042", location: "Mumbai Warehouse", on_hand: 7, as_of: { date: "2026-10-31" } }),
        row(4, { sku: "NB-1", available: "-3" }),
      ],
      TODAY,
    );
    expect(problems).toEqual([]);
    expect(notTracked).toBe(0);
    expect(drafts).toEqual([
      { sku: "PEN-1", skuKey: "pen-1", title: "Pen", location: "Delhi Warehouse", onHand: 12, available: 10, committed: 2, incoming: null, unavailable: null, asOf: TODAY, firstRow: 2 },
      { sku: "0042", skuKey: "0042", title: null, location: "Mumbai Warehouse", onHand: 7, available: null, committed: null, incoming: null, unavailable: null, asOf: "2026-10-31", firstRow: 3 },
      { sku: "NB-1", skuKey: "nb-1", title: null, location: "", onHand: null, available: -3, committed: null, incoming: null, unavailable: null, asOf: TODAY, firstRow: 4 },
    ]);
  });

  it("leaves out a row dated after today and says why, so it can never become the latest count", () => {
    const { drafts, problems } = buildStockDrafts(
      [row(2, { sku: "A-1", available: "5", as_of: { date: "2026-12-11" } }), row(3, { sku: "A-2", available: "6", as_of: { date: TODAY } }), row(4, { sku: "A-3", available: "7" })],
      TODAY,
    );
    expect(drafts.map((draft) => [draft.sku, draft.asOf])).toEqual([["A-2", TODAY], ["A-3", TODAY]]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatchObject({ row: 2 });
    expect(problems[0].message).toMatch(/2026-12-11.*after today/);
  });

  it("leaves out rows that name no SKU or say nothing about stock, and counts the latter", () => {
    const { drafts, notTracked } = buildStockDrafts([row(2, { available: "5" }), row(3, { sku: "A-1", available: "not stocked", on_hand: "not stocked" }), row(4, { sku: "A-2", on_hand: 1 })], TODAY);
    expect(drafts.map((draft) => draft.sku)).toEqual(["A-2"]);
    expect(notTracked).toBe(1);
  });

  it("keeps the first of a SKU repeated at the same place on the same day, and says so; the same SKU elsewhere or another day is its own row", () => {
    const { drafts, problems } = buildStockDrafts(
      [
        row(2, { sku: "A-1", location: "Delhi", available: "5" }),
        row(3, { sku: "a-1 ", location: "DELHI", available: "9" }),
        row(4, { sku: "A-1", location: "Mumbai", available: "2" }),
        row(5, { sku: "A-1", location: "Delhi", available: "7", as_of: { date: "2026-11-01" } }),
      ],
      TODAY,
    );
    expect(drafts.map((draft) => [draft.location, draft.available, draft.asOf])).toEqual([
      ["Delhi", 5, TODAY],
      ["Mumbai", 2, TODAY],
      ["Delhi", 7, "2026-11-01"],
    ]);
    expect(problems).toEqual([{ row: 3, message: "a-1 at DELHI is on row 2 as well. The first one was used." }]);
  });

  it("matches SKUs to sales without regard to case, spaces or a leading apostrophe", () => {
    expect(skuKeyOf("  PEN-GEL-BLU ")).toBe("pen-gel-blu");
    expect(skuKeyOf("'00123")).toBe("00123");
  });
});

describe("the sample stock files", () => {
  const { orders } = generateOrders();
  const stock = generateStock(orders);

  it("cover every stock situation the screens describe", () => {
    const bySku = new Map<string, number>();
    for (const entry of stock) bySku.set(entry.sku, (bySku.get(entry.sku) ?? 0) + entry.available);
    expect(bySku.get("PEN-GEL-BLU")).toBe(0);
    expect(bySku.get(DEAD_SKU.sku)).toBe(120);
    expect(bySku.has("ACC-GEO-BOX")).toBe(false);
    expect(bySku.has(NOT_STOCKED_SKU)).toBe(false);
    expect((bySku.get("NT-STK-6") ?? 0)).toBeGreaterThan(200);
  });

  it("add up: on hand is available plus committed plus unavailable, in every row", () => {
    for (const entry of stock) expect(entry.onHand, `${entry.sku} @ ${entry.location}`).toBe(entry.available + entry.committed + entry.unavailable);
  });

  it("write Shopify's file with a 'not stocked' row, and the stock report with its date", () => {
    expect(shopifyInventoryCsv(stock)).toContain("not stocked");
    const [, ...lines] = table(prozoStockCsv(stock, "2026-10-31"));
    expect(lines.length).toBe(stock.length);
    expect(lines.every((line) => line[8] === "2026-10-31")).toBe(true);
  });
});
