// Pushes a made-up Shopify products file through the real import pipeline into a throwaway business and checks the product
// costs that land in Cost Master: a first import covers all history, a changed cost starts a new period from today and leaves
// earlier days alone, nothing is ever blanked by a thinner file, and a rollback puts every period back exactly.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getCoverage } from "@/lib/coverage";
import { isWellFormed, type StoredRule } from "@/lib/costs/series";
import { COST_BASELINE } from "@/lib/costs/types";
import { addDays, todayInTimezone } from "@/lib/date-range";
import { db } from "@/lib/db";
import { SAMPLE_PRODUCTS } from "@/lib/samples/catalog";
import { productsCsv } from "@/lib/samples/products";
import { generateOrders, shopifyCsv } from "@/lib/samples/shopify";
import { createTenant, importFile, rollback, type Tenant } from "@/tests/db/harness";

const TODAY = todayInTimezone("Asia/Kolkata");
const FILE = { source: "shopify", reportType: "products", fileName: "SAMPLE-shopify-products.csv" } as const;
const day = (value: Date | null) => (value ? value.toISOString().slice(0, 10) : null);

const rulesOf = async (businessId: string, sku?: string) =>
  (await db.costRule.findMany({ where: { businessId, costType: "cogs", scope: "sku", ...(sku ? { scopeRef: sku } : {}) }, orderBy: [{ scopeRef: "asc" }, { effectiveFrom: "asc" }] })).map((rule) => ({
    id: rule.id,
    sku: rule.scopeRef,
    value: Number(rule.value),
    amountType: rule.amountType,
    from: day(rule.effectiveFrom),
    to: day(rule.effectiveTo),
    importId: rule.createdByImportId,
  }));

const withCosts = (changes: Record<string, number | null>) => productsCsv(SAMPLE_PRODUCTS, (product) => (product.sku in changes ? changes[product.sku] : product.cost));

describe("Shopify products importer, against the database", () => {
  let tenant: Tenant;
  let first: Awaited<ReturnType<typeof importFile>>;

  beforeAll(async () => {
    tenant = await createTenant("shopify-products");
    first = await importFile(tenant, { ...FILE, content: productsCsv() });
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("creates a cost for every SKU, counting only the variant rows, not the extra-image rows", () => {
    expect(first.summary.invalidRows).toBe(0);
    expect(first.summary.imported).toMatchObject({ created: SAMPLE_PRODUCTS.length, updated: 0 });
    expect(first.summary.imported?.problems).toBeUndefined();
  });

  it("holds each cost from the start with no end, as a rupee amount per unit, tied to the import", async () => {
    const rules = await rulesOf(tenant.businessId);
    expect(rules).toHaveLength(SAMPLE_PRODUCTS.length);
    for (const product of SAMPLE_PRODUCTS) {
      const own = rules.filter((rule) => rule.sku === product.sku);
      expect(own, product.sku).toEqual([{ id: expect.any(String), sku: product.sku, value: product.cost, amountType: "fixed", from: COST_BASELINE, to: null, importId: first.importId }]);
    }
  });

  it("writes every rule to the import ledger", async () => {
    const effects = await db.importEffect.findMany({ where: { importId: first.importId, entity: "costRule" } });
    expect(effects).toHaveLength(SAMPLE_PRODUCTS.length);
    expect(effects.every((effect) => effect.action === "created")).toBe(true);
  });

  it("leaves everything alone when the same costs come again", async () => {
    const before = await rulesOf(tenant.businessId);
    const again = await importFile(tenant, { ...FILE, fileName: "SAMPLE-shopify-products-2.csv", content: productsCsv().replace(/Pack of 10/g, "Pack of Ten") });
    expect(again.summary.imported).toMatchObject({ created: 0, updated: 0, skipped: SAMPLE_PRODUCTS.length });
    expect(await rulesOf(tenant.businessId)).toEqual(before);
    await rollback(tenant, again.importId);
    expect(await rulesOf(tenant.businessId)).toEqual(before);
  });
});

describe("a cost that changes in a later file", () => {
  let tenant: Tenant;
  let first: Awaited<ReturnType<typeof importFile>>;
  let second: Awaited<ReturnType<typeof importFile>>;

  beforeAll(async () => {
    tenant = await createTenant("shopify-products-change");
    first = await importFile(tenant, { ...FILE, content: productsCsv() });
    second = await importFile(tenant, { ...FILE, fileName: "SAMPLE-shopify-products-new-costs.csv", content: withCosts({ "PEN-GEL-BLU": 70, "NB-A5-RUL": 55.5 }) });
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("starts a new period today for each changed SKU, and changes nothing else", () => {
    expect(second.summary.imported).toMatchObject({ created: 0, updated: 2, skipped: SAMPLE_PRODUCTS.length - 2 });
  });

  it("ends the old cost the day before and keeps it for every earlier order", async () => {
    const pen = await rulesOf(tenant.businessId, "PEN-GEL-BLU");
    expect(pen).toEqual([
      { id: expect.any(String), sku: "PEN-GEL-BLU", value: 62, amountType: "fixed", from: COST_BASELINE, to: addDays(TODAY, -1), importId: first.importId },
      { id: expect.any(String), sku: "PEN-GEL-BLU", value: 70, amountType: "fixed", from: TODAY, to: null, importId: second.importId },
    ]);
    const notebook = await rulesOf(tenant.businessId, "NB-A5-RUL");
    expect(notebook.map((rule) => [rule.value, rule.from, rule.to])).toEqual([
      [48, COST_BASELINE, addDays(TODAY, -1)],
      [55.5, TODAY, null],
    ]);
  });

  it("never leaves overlapping periods", async () => {
    const all = await db.costRule.findMany({ where: { businessId: tenant.businessId } });
    const bySku = new Map<string, StoredRule[]>();
    for (const rule of all) {
      const stored: StoredRule = {
        id: rule.id,
        costType: "cogs",
        scope: "sku",
        scopeRef: rule.scopeRef,
        amountType: rule.amountType,
        value: Number(rule.value),
        effectiveFrom: day(rule.effectiveFrom)!,
        effectiveTo: day(rule.effectiveTo),
      };
      bySku.set(rule.scopeRef!, [...(bySku.get(rule.scopeRef!) ?? []), stored]);
    }
    for (const [sku, series] of bySku) expect(isWellFormed(series), sku).toBe(true);
  });

  it("can't roll back the first import while the second changed the same costs, and says which to roll back first", async () => {
    await expect(rollback(tenant, first.importId)).rejects.toThrow(/Roll back .*new-costs.* first/);
  });

  it("puts the old periods back exactly when the second import is rolled back", async () => {
    await rollback(tenant, second.importId);
    const pen = await rulesOf(tenant.businessId, "PEN-GEL-BLU");
    expect(pen).toEqual([{ id: expect.any(String), sku: "PEN-GEL-BLU", value: 62, amountType: "fixed", from: COST_BASELINE, to: null, importId: first.importId }]);
    expect((await rulesOf(tenant.businessId)).map((rule) => [rule.sku, rule.value, rule.to])).toEqual(
      [...SAMPLE_PRODUCTS].sort((a, b) => a.sku.localeCompare(b.sku)).map((product) => [product.sku, product.cost, null]),
    );
  });

  it("then lets the first import be rolled back, removing every cost it made", async () => {
    await rollback(tenant, first.importId);
    expect(await rulesOf(tenant.businessId)).toEqual([]);
    expect(await db.importEffect.count({ where: { importId: { in: [first.importId, second.importId] } } })).toBe(0);
  });
});

describe("what a thinner or different file does", () => {
  let tenant: Tenant;

  beforeAll(async () => {
    tenant = await createTenant("shopify-products-thin");
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("never blanks a cost: a SKU with no cost in the file keeps the one it had, and isn't made free", async () => {
    await importFile(tenant, { ...FILE, content: productsCsv() });
    const thin = await importFile(tenant, { ...FILE, fileName: "SAMPLE-shopify-products-thin.csv", content: withCosts({ "PEN-GEL-BLU": null, "PEN-BAL-BLK": null }) });
    expect(thin.summary.imported).toMatchObject({ created: 0, updated: 0 });
    expect(thin.summary.imported?.skipped).toBe(SAMPLE_PRODUCTS.length);
    const pen = await rulesOf(tenant.businessId, "PEN-GEL-BLU");
    expect(pen.map((rule) => [rule.value, rule.to])).toEqual([[62, null]]);
  });

  it("with skip-existing, adds only the SKUs that have no cost yet", async () => {
    const other = await createTenant("shopify-products-skip");
    try {
      await importFile(other, { ...FILE, content: withCosts({ "DSK-ORG-1": null, "FLD-A4-5": null }) });
      expect(await db.costRule.count({ where: { businessId: other.businessId } })).toBe(SAMPLE_PRODUCTS.length - 2);
      const result = await importFile(other, { ...FILE, fileName: "SAMPLE-shopify-products-all.csv", strategy: "skip_existing", content: withCosts({ "PEN-GEL-BLU": 99 }) });
      expect(result.summary.imported).toMatchObject({ created: 2, updated: 0 });
      expect((await rulesOf(other.businessId, "PEN-GEL-BLU")).map((rule) => [rule.value, rule.to])).toEqual([[62, null]]);
      expect(await db.costRule.count({ where: { businessId: other.businessId } })).toBe(SAMPLE_PRODUCTS.length);
    } finally {
      await other.dispose();
    }
  });

  it("treats a SKU in another case as the same SKU, so a cost isn't entered twice", async () => {
    const other = await createTenant("shopify-products-case");
    try {
      await importFile(other, { ...FILE, content: withCosts({}) });
      const lower = productsCsv(SAMPLE_PRODUCTS, (product) => product.cost).replace(/PEN-GEL-BLU/g, "pen-gel-blu");
      const result = await importFile(other, { ...FILE, fileName: "SAMPLE-shopify-products-lower.csv", content: lower });
      expect(result.summary.imported).toMatchObject({ created: 0, updated: 0 });
      expect(await db.costRule.count({ where: { businessId: other.businessId, scopeRef: { equals: "pen-gel-blu", mode: "insensitive" } } })).toBe(1);
    } finally {
      await other.dispose();
    }
  });

  it("changes the period of a hand-typed cost as it does an imported one", async () => {
    const other = await createTenant("shopify-products-manual");
    try {
      await db.costRule.create({ data: { businessId: other.businessId, costType: "cogs", scope: "sku", scopeRef: "PEN-GEL-BLU", amountType: "fixed", value: 60, effectiveFrom: new Date(`${COST_BASELINE}T00:00:00Z`) } });
      const result = await importFile(other, { ...FILE, content: withCosts({}) });
      expect(result.summary.imported).toMatchObject({ created: SAMPLE_PRODUCTS.length - 1, updated: 1 });
      const pen = await rulesOf(other.businessId, "PEN-GEL-BLU");
      expect(pen.map((rule) => [rule.value, rule.from, rule.to, rule.importId === result.importId])).toEqual([
        [60, COST_BASELINE, addDays(TODAY, -1), false],
        [62, TODAY, null, true],
      ]);
      await rollback(other, result.importId);
      expect((await rulesOf(other.businessId, "PEN-GEL-BLU")).map((rule) => [rule.value, rule.from, rule.to])).toEqual([[60, COST_BASELINE, null]]);
    } finally {
      await other.dispose();
    }
  });

  it("keeps the first cost of a SKU that has two in one file, and reports the second", async () => {
    const other = await createTenant("shopify-products-dup");
    try {
      const extra = `${productsCsv()}other,Other,,,,,,,,,PEN-GEL-BLU,,,,,,150.00,,,,,,,99.00,active\r\n`;
      const result = await importFile(other, { ...FILE, content: extra });
      expect(result.summary.imported?.problems?.count).toBe(1);
      expect(result.summary.imported?.problems?.examples[0].message).toMatch(/PEN-GEL-BLU.*different cost/);
      expect((await rulesOf(other.businessId, "PEN-GEL-BLU")).map((rule) => rule.value)).toEqual([62]);
    } finally {
      await other.dispose();
    }
  });

  it("refuses rows whose SKU Excel has turned into a number, a cost with no SKU and a negative cost, before anything loads", async () => {
    const other = await createTenant("shopify-products-bad");
    try {
      const bad = `${productsCsv()}x,X,,,,,,,,,1.2E+12,,,,,,10.00,,,,,,,5.00,active\r\ny,Y,,,,,,,,,,,,,,,10.00,,,,,,,7.00,active\r\nz,Z,,,,,,,,,NEG-1,,,,,,10.00,,,,,,,-4.00,active\r\n`;
      const reviewed = await importFile(other, { ...FILE, content: bad, validateOnly: true });
      const codes = reviewed.summary.issues.map((issue) => `${issue.code}:${issue.severity}`);
      expect(codes).toEqual(expect.arrayContaining(["mangled_sku:error", "cost_without_sku:error", "negative_cost:error"]));
      expect(reviewed.summary.invalidRows).toBe(3);
      expect(reviewed.summary.validRows).toBeGreaterThanOrEqual(SAMPLE_PRODUCTS.length);
    } finally {
      await other.dispose();
    }
  });
});

describe("what counts as having Shopify data", () => {
  it("is the orders, not the products file: product costs alone don't light up the sales screens", async () => {
    const tenant = await createTenant("shopify-products-coverage");
    try {
      await importFile(tenant, { ...FILE, content: productsCsv() });
      expect((await getCoverage(tenant.businessId)).shopify).toBe(false);
      await importFile(tenant, { source: "shopify", reportType: "orders", fileName: "SAMPLE-shopify-orders.csv", content: shopifyCsv(generateOrders().orders.slice(0, 40)) });
      expect((await getCoverage(tenant.businessId)).shopify).toBe(true);
    } finally {
      await tenant.dispose();
    }
  });
});
