// Shopify's "Export products" CSV, read for one thing: each variant's "Cost per item", which becomes that SKU's product cost
// (COGS) in Cost Master. One row per variant (extra rows only carry more images and have no SKU); rows are matched to sales by
// SKU, never by name.
//
// A SKU with no cost yet gets a cost that holds "from the start" so it covers every order, however old. A SKU whose cost is
// different in a later file gets a NEW period from the day of the import, so earlier orders keep the cost they had; the same
// cost again changes nothing. A blank "Cost per item" is "not reported", never zero.
import type { Prisma } from "@/generated/prisma/client";
import { COST_BASELINE } from "@/lib/costs/types";
import { planSetFrom, seriesKeyOf, type StoredRule } from "@/lib/costs/series";
import { todayInTimezone } from "@/lib/date-range";
import { Ledger, clearEffects, effectsOf, snapshot } from "../ledger";
import type { FieldDef, ImportDefinition, LoadProblem, MappedRecord, NormalizeContext, NormalizeResult, NormalizeRow, RowIssue } from "../types";

export const PRODUCT_FIELDS: FieldDef[] = [
  { key: "handle", label: "Product handle", type: "string", aliases: ["handle", "product handle", "url handle"] },
  { key: "title", label: "Product name", type: "string", aliases: ["title", "product title", "product name"] },
  { key: "sku", label: "SKU", type: "string", aliases: ["variant sku", "sku", "item sku"] },
  { key: "cost", label: "Cost per item", type: "currency", aliases: ["cost per item", "variant cost", "unit cost", "cost price", "cogs", "cost"] },
];

/** An SKU that Excel has turned into scientific notation ("1.2E+12") has lost its digits and would match nothing. */
const MANGLED_SKU = /^[\d.,]+e[+-]?\d+$/i;

const textOf = (record: MappedRecord, key: string): string | null => {
  const value = record[key];
  if (value === null || value === undefined) return null;
  const text = (typeof value === "object" ? value.date : String(value)).replace(/^'+/, "").trim();
  return text === "" ? null : text;
};
const numberOf = (record: MappedRecord, key: string): number | null => {
  const value = record[key];
  return typeof value === "number" ? value : null;
};

/** Rules that can only be judged once the row is read: a cost without a SKU, a SKU Excel damaged, a negative cost. */
export function checkProductRow(record: MappedRecord): RowIssue[] {
  const sku = textOf(record, "sku");
  const cost = numberOf(record, "cost");
  const issues: RowIssue[] = [];
  if (sku !== null && MANGLED_SKU.test(sku)) {
    issues.push({
      code: "mangled_sku",
      severity: "error",
      field: "sku",
      message: "This SKU looks like Excel turned it into a number (such as 1.2E+12), so its digits are lost. Export the file again and import the CSV without opening it in Excel, or format the SKU column as text.",
      value: sku.slice(0, 40),
    });
  }
  if (cost !== null && cost < 0) issues.push({ code: "negative_cost", severity: "error", field: "cost", message: "Cost per item can't be negative." });
  if (cost !== null && sku === null) {
    issues.push({ code: "cost_without_sku", severity: "error", field: "sku", message: "This row has a cost but no SKU, so the cost can't be tied to what sold. Give the variant a SKU in Shopify." });
  }
  if (cost === 0) issues.push({ code: "zero_cost", severity: "warning", field: "cost", message: "Cost per item is 0, which counts the item as free. Leave it blank if the cost isn't known." });
  return issues;
}

export type CostDraft = { sku: string; cost: number; firstRow: number };

/** One draft per SKU that has a cost. A SKU that appears twice with different costs keeps its first cost and reports the clash. */
export function buildCostDrafts(rows: NormalizeRow[]): { drafts: CostDraft[]; problems: LoadProblem[]; withoutCost: number } {
  const bySku = new Map<string, CostDraft>();
  const problems: LoadProblem[] = [];
  let withoutCost = 0;
  for (const { rowNumber, record } of rows) {
    const sku = textOf(record, "sku");
    if (sku === null) continue; // a row of extra images, or of the product only
    const cost = numberOf(record, "cost");
    if (cost === null) {
      withoutCost += 1;
      continue;
    }
    const key = sku.toLowerCase();
    const seen = bySku.get(key);
    if (!seen) {
      bySku.set(key, { sku, cost, firstRow: rowNumber });
    } else if (Math.round(seen.cost * 10_000) !== Math.round(cost * 10_000)) {
      problems.push({ row: rowNumber, message: `${sku} has a different cost here (₹${cost}) than on row ${seen.firstRow} (₹${seen.cost}). The first one was used.` });
    }
  }
  return { drafts: [...bySku.values()], problems, withoutCost };
}

type RuleRecord = Prisma.CostRuleGetPayload<Record<string, never>>;

const day = (value: Date): string => value.toISOString().slice(0, 10);
const asDate = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);
const stored = (row: RuleRecord): StoredRule => ({
  id: row.id,
  costType: "cogs",
  scope: "sku",
  scopeRef: row.scopeRef,
  amountType: row.amountType,
  value: Number(row.value),
  effectiveFrom: day(row.effectiveFrom),
  effectiveTo: row.effectiveTo ? day(row.effectiveTo) : null,
});

export async function loadProductCosts(ctx: NormalizeContext, rows: NormalizeRow[]): Promise<NormalizeResult> {
  const { tx, businessId, importId, strategy, timeZone } = ctx;
  const { drafts, problems, withoutCost } = buildCostDrafts(rows);
  const result: NormalizeResult = { created: 0, updated: 0, skipped: withoutCost + problems.length, problems };
  if (drafts.length === 0) return result;
  const ledger = new Ledger(tx, importId);
  const today = todayInTimezone(timeZone);

  // The business's SKU costs, grouped by SKU (case and spaces ignored), so every draft finds its own history.
  const existing = await tx.costRule.findMany({ where: { businessId, costType: "cogs", scope: "sku" } });
  const bySeries = new Map<string, RuleRecord[]>();
  for (const rule of existing) {
    const key = seriesKeyOf({ costType: "cogs", scope: "sku", scopeRef: rule.scopeRef });
    bySeries.set(key, [...(bySeries.get(key) ?? []), rule]);
  }

  const fresh: Prisma.CostRuleCreateManyInput[] = [];
  for (const draft of drafts) {
    const history = bySeries.get(seriesKeyOf({ costType: "cogs", scope: "sku", scopeRef: draft.sku })) ?? [];

    if (history.length === 0) {
      fresh.push({
        businessId,
        costType: "cogs",
        scope: "sku",
        scopeRef: draft.sku,
        amountType: "fixed",
        value: draft.cost,
        effectiveFrom: asDate(COST_BASELINE),
        effectiveTo: null,
        createdByImportId: importId,
      });
      continue;
    }

    // Written by this very import (the file's rows landed in two chunks): it was handled already.
    const mine = history.find((rule) => rule.createdByImportId === importId);
    if (mine) {
      if (Math.round(Number(mine.value) * 10_000) !== Math.round(draft.cost * 10_000)) {
        problems.push({ row: draft.firstRow, message: `${draft.sku} has two different costs in this file. The first was used.` });
      }
      result.skipped += 1;
      continue;
    }
    if (strategy === "skip_existing") {
      result.skipped += 1;
      continue;
    }

    const plan = planSetFrom(history.map(stored), today, { amountType: "fixed", value: draft.cost });
    if (plan.updates.length === 0 && plan.create === null) {
      result.skipped += 1; // already this cost today
      continue;
    }
    const before = plan.updates.map((update) => history.find((rule) => rule.id === update.id)!);
    await ledger.updated("costRule", before.map((rule) => ({ id: rule.id, before: snapshot(rule) })));
    for (const update of plan.updates) {
      await tx.costRule.update({
        where: { id: update.id },
        data: {
          ...(update.data.amountType ? { amountType: update.data.amountType } : {}),
          ...(update.data.value !== undefined ? { value: update.data.value } : {}),
          ...(update.data.effectiveTo !== undefined ? { effectiveTo: update.data.effectiveTo ? asDate(update.data.effectiveTo) : null } : {}),
        },
      });
    }
    if (plan.create) {
      const made = await tx.costRule.create({
        data: {
          businessId,
          costType: "cogs",
          scope: "sku",
          scopeRef: history[0].scopeRef,
          amountType: plan.create.amountType,
          value: plan.create.value,
          effectiveFrom: asDate(plan.create.effectiveFrom),
          effectiveTo: plan.create.effectiveTo ? asDate(plan.create.effectiveTo) : null,
          createdByImportId: importId,
        },
        select: { id: true },
      });
      await ledger.created("costRule", [made.id]);
    }
    result.updated += 1;
  }

  if (fresh.length > 0) {
    const created = await tx.costRule.createManyAndReturn({ data: fresh, select: { id: true } });
    await ledger.created("costRule", created.map((rule) => rule.id));
    result.created += created.length;
  }
  return result;
}

type RuleBefore = { amountType?: "fixed" | "percentage"; value?: string | number; effectiveTo?: string | null };

/** Removes the costs the import created and puts back the periods it ended or changed. */
export async function rollbackProductCosts({ tx, importId }: { tx: Prisma.TransactionClient; businessId: string; importId: string }): Promise<void> {
  const effects = await effectsOf(tx, importId, "costRule");
  for (const effect of effects.filter((entry) => entry.action === "updated")) {
    const before = effect.before as RuleBefore | null;
    if (!before) continue;
    await tx.costRule.updateMany({
      where: { id: effect.entityId },
      data: {
        ...(before.amountType ? { amountType: before.amountType } : {}),
        ...(before.value !== undefined ? { value: before.value } : {}),
        effectiveTo: before.effectiveTo ? new Date(before.effectiveTo) : null,
      },
    });
  }
  await tx.costRule.deleteMany({ where: { id: { in: effects.filter((entry) => entry.action === "created").map((entry) => entry.entityId) } } });
  await clearEffects(tx, importId);
}

export const SHOPIFY_PRODUCTS: ImportDefinition = {
  source: "shopify",
  reportType: "products",
  label: "Products (cost per item)",
  fields: PRODUCT_FIELDS,
  checkRecord: checkProductRow,
  normalize: loadProductCosts,
  rollback: rollbackProductCosts,
};
