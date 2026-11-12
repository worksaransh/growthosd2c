import { parse } from "csv-parse/sync";
import { describe, expect, it } from "vitest";
import { SAMPLE_PRODUCTS } from "@/lib/samples/catalog";
import { SHOPIFY_PRODUCT_HEADERS, handleOf, productsCsv } from "@/lib/samples/products";
import { inferColumns } from "../infer";
import { suggestMapping } from "../mapping";
import type { MappedRecord, NormalizeRow } from "../types";
import { PRODUCT_FIELDS, SHOPIFY_PRODUCTS, buildCostDrafts, checkProductRow } from "./shopify-products";

const row = (rowNumber: number, record: Partial<MappedRecord>): NormalizeRow => ({ rowNumber, record: { handle: null, title: null, sku: null, cost: null, ...record } });

const table = (text: string): string[][] => parse(text, { skip_empty_lines: true, relax_column_count: true }) as string[][];

describe("column mapping for Shopify's products file", () => {
  const [headers, firstRow] = table(productsCsv());
  const { map } = suggestMapping(SHOPIFY_PRODUCTS, inferColumns(headers, [firstRow]));

  it("reads Shopify's own column names", () => {
    expect(headers).toEqual([...SHOPIFY_PRODUCT_HEADERS]);
    expect(map.handle).toBe("Handle");
    expect(map.title).toBe("Title");
    expect(map.sku).toBe("Variant SKU");
    expect(map.cost).toBe("Cost per item");
  });

  it("needs nothing in particular on every row, because rows of extra images carry no SKU", () => {
    expect(PRODUCT_FIELDS.filter((field) => field.required)).toEqual([]);
  });

  it("is the Shopify products report, with a rollback", () => {
    expect(SHOPIFY_PRODUCTS).toMatchObject({ source: "shopify", reportType: "products" });
    expect(SHOPIFY_PRODUCTS.rollback).toBeTypeOf("function");
    expect(SHOPIFY_PRODUCTS.normalize).toBeTypeOf("function");
  });

  it("recognises other common names for the cost and the SKU", () => {
    const other = suggestMapping(SHOPIFY_PRODUCTS, inferColumns(["Product", "Item SKU", "Unit cost"], [["A", "X-1", "5"]])).map;
    expect(other.sku).toBe("Item SKU");
    expect(other.cost).toBe("Unit cost");
  });
});

describe("checking a product row", () => {
  it("accepts a row with a SKU and a cost, and ignores a row of extra images", () => {
    expect(checkProductRow({ sku: "PEN-1", cost: 62 })).toEqual([]);
    expect(checkProductRow({ sku: "PEN-1", cost: null })).toEqual([]);
    expect(checkProductRow({ sku: null, cost: null })).toEqual([]);
  });

  it("refuses a SKU Excel has turned into scientific notation", () => {
    for (const sku of ["1.23E+12", "5E+5", "4.0394e+17"]) {
      const issues = checkProductRow({ sku, cost: 10 });
      expect(issues.map((issue) => issue.code), sku).toContain("mangled_sku");
      expect(issues.find((issue) => issue.code === "mangled_sku")?.severity).toBe("error");
    }
    expect(checkProductRow({ sku: "1E5-BLUE", cost: 10 })).toEqual([]);
    expect(checkProductRow({ sku: "00123", cost: 10 })).toEqual([]);
  });

  it("refuses a cost with no SKU to tie it to, and a negative cost", () => {
    expect(checkProductRow({ sku: null, cost: 40 })).toMatchObject([{ code: "cost_without_sku", severity: "error" }]);
    expect(checkProductRow({ sku: "A", cost: -3 })).toMatchObject([{ code: "negative_cost", severity: "error" }]);
  });

  it("warns, without refusing, when the cost is zero", () => {
    expect(checkProductRow({ sku: "A", cost: 0 })).toMatchObject([{ code: "zero_cost", severity: "warning" }]);
  });
});

describe("working out which SKUs have a cost", () => {
  it("takes one cost per SKU and skips image rows and blank costs, counting the blanks", () => {
    const { drafts, problems, withoutCost } = buildCostDrafts([
      row(2, { handle: "a", sku: "A-1", cost: 10 }),
      row(3, { handle: "a" }),
      row(4, { handle: "b", sku: "B-1", cost: null }),
      row(5, { handle: "c", sku: "C-1", cost: 7.5 }),
    ]);
    expect(drafts).toEqual([
      { sku: "A-1", cost: 10, firstRow: 2 },
      { sku: "C-1", cost: 7.5, firstRow: 5 },
    ]);
    expect(withoutCost).toBe(1);
    expect(problems).toEqual([]);
  });

  it("treats the same SKU in another case, with the same cost, as one", () => {
    const { drafts, problems } = buildCostDrafts([row(2, { sku: "PEN-1", cost: 62 }), row(9, { sku: "pen-1", cost: 62.00001 })]);
    expect(drafts).toEqual([{ sku: "PEN-1", cost: 62, firstRow: 2 }]);
    expect(problems).toEqual([]);
  });

  it("keeps the first cost of a SKU that appears with two, and says so", () => {
    const { drafts, problems } = buildCostDrafts([row(2, { sku: "PEN-1", cost: 62 }), row(9, { sku: "PEN-1", cost: 70 })]);
    expect(drafts).toEqual([{ sku: "PEN-1", cost: 62, firstRow: 2 }]);
    expect(problems).toHaveLength(1);
    expect(problems[0].row).toBe(9);
    expect(problems[0].message).toMatch(/PEN-1.*different cost.*row 2/);
  });
});

describe("the sample products file", () => {
  it("has a row per product with its cost, and extra rows of images with no SKU", () => {
    const [headers, ...rows] = table(productsCsv());
    expect(rows.length).toBe(SAMPLE_PRODUCTS.length + Math.ceil(SAMPLE_PRODUCTS.length / 3));
    const sku = headers.indexOf("Variant SKU");
    const cost = headers.indexOf("Cost per item");
    const withSku = rows.filter((cells) => cells[sku] !== "");
    expect(withSku.map((cells) => [cells[sku], Number(cells[cost])])).toEqual(SAMPLE_PRODUCTS.map((product) => [product.sku, product.cost]));
    expect(rows.filter((cells) => cells[sku] === "").every((cells) => cells[cost] === "")).toBe(true);
  });

  it("can leave a cost blank, for a product whose cost isn't known", () => {
    const [headers, ...rows] = table(productsCsv(SAMPLE_PRODUCTS, (product) => (product.sku === "PEN-GEL-BLU" ? null : product.cost)));
    const sku = headers.indexOf("Variant SKU");
    const cost = headers.indexOf("Cost per item");
    expect(rows.find((cells) => cells[sku] === "PEN-GEL-BLU")?.[cost]).toBe("");
    expect(rows.find((cells) => cells[sku] === "PEN-BAL-BLK")?.[cost]).toBe("88.00");
    expect(handleOf("Gel Pen Blue (Pack of 10)")).toBe("gel-pen-blue-pack-of-10");
  });
});
