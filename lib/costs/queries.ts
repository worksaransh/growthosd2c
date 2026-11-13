// Reading what Cost Master shows: every SKU that has sold (with its cost today), the other cost rules grouped into series,
// the expenses, and how much of what was sold has a product cost.
import { Prisma } from "@/generated/prisma/client";
import { getBusiness } from "@/lib/business";
import { todayInTimezone } from "@/lib/date-range";
import { db } from "@/lib/db";
import { ruleOn, seriesKeyOf, type StoredRule } from "./series";
import type { AmountTypeKey, CostRuleRow, CostScopeKey, CostTypeKey, ExpenseRow } from "./types";

const day = (value: Date): string => value.toISOString().slice(0, 10);
const f = (value: unknown): number => (value === null || value === undefined ? 0 : Number(value));

type RuleRecord = Prisma.CostRuleGetPayload<Record<string, never>>;

const toRow = (record: RuleRecord): CostRuleRow => ({
  id: record.id,
  costType: record.costType as CostTypeKey,
  scope: record.scope as CostScopeKey,
  scopeRef: record.scopeRef,
  amountType: record.amountType as AmountTypeKey,
  value: Number(record.value),
  effectiveFrom: day(record.effectiveFrom),
  effectiveTo: record.effectiveTo ? day(record.effectiveTo) : null,
  note: record.note,
  imported: record.createdByImportId !== null,
});

const asStored = (row: CostRuleRow): StoredRule => ({
  id: row.id,
  costType: row.costType,
  scope: row.scope,
  scopeRef: row.scopeRef,
  amountType: row.amountType,
  value: row.value,
  effectiveFrom: row.effectiveFrom,
  effectiveTo: row.effectiveTo,
});

export type SkuCostRow = {
  sku: string;
  title: string | null;
  units: number;
  /** What the SKU sold for after discounts, on orders that stood. */
  revenue: number;
  lastSold: string | null;
  /** The cost in force today. */
  cost: { value: number; since: string; ruleId: string; imported: boolean } | null;
  /** A change that starts later. */
  upcoming: { value: number; from: string } | null;
  /** The last cost this SKU had, when it has none today because that one ended. */
  ended: { value: number; until: string } | null;
  /** Every stretch of the cost, newest first. */
  history: CostRuleRow[];
};

export type CostCoverage = {
  skusSold: number;
  /** Sold SKUs with a cost in force today. */
  skusCosted: number;
  revenue: number;
  costedRevenue: number;
  /** Sales lines with no SKU in the order data, which can't be given a SKU cost. */
  unskuedLines: number;
  unskuedRevenue: number;
};

export type CostSeries = {
  key: string;
  costType: CostTypeKey;
  scope: CostScopeKey;
  scopeRef: string | null;
  /** The stretch in force today, if any. */
  current: CostRuleRow | null;
  /** Every stretch, newest first. */
  periods: CostRuleRow[];
};

export type CostSetup = {
  today: string;
  skus: SkuCostRow[];
  coverage: CostCoverage;
  series: CostSeries[];
  expenses: ExpenseRow[];
  /** Sales channels seen in the orders, for a channel-specific cost. */
  channels: string[];
  /** Whether any orders are imported at all. */
  hasOrders: boolean;
};

/** Every expense entered, newest first: what the P&L takes off contribution. */
export async function listExpenses(businessId: string): Promise<ExpenseRow[]> {
  const rows = await db.expense.findMany({ where: { businessId }, orderBy: [{ date: "desc" }, { createdAt: "desc" }] });
  return rows.map((expense) => ({
    id: expense.id,
    category: expense.category,
    amount: Number(expense.amount),
    date: day(expense.date),
    endDate: expense.endDate ? day(expense.endDate) : null,
    recurrence: expense.recurrence,
    isFixed: expense.isFixed,
    note: expense.note,
  }));
}

/**
 * The product cost in force on `today` for every SKU that has one (keyed by the SKU, trimmed and lower-cased). It reads only the SKU cost
 * rules, so a screen that just needs a cost to value stock doesn't pay for `loadCostSetup`, which also totals everything ever sold.
 */
export async function currentSkuCosts(businessId: string, today: string): Promise<Map<string, number>> {
  const records = await db.costRule.findMany({ where: { businessId, costType: "cogs", scope: "sku" }, orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }] });
  const history = new Map<string, StoredRule[]>();
  for (const record of records) {
    if (!record.scopeRef) continue;
    const key = record.scopeRef.trim().toLowerCase();
    history.set(key, [...(history.get(key) ?? []), asStored(toRow(record))]);
  }
  const costs = new Map<string, number>();
  for (const [key, rules] of history) {
    const rule = ruleOn(rules, today);
    if (rule) costs.set(key, rule.value);
  }
  return costs;
}

const MAX_SKUS = 1000;

type SoldRow = { sku: string; title: string | null; units: number; revenue: number; last_sold: Date | null };

export async function loadCostSetup(businessId: string): Promise<CostSetup> {
  const business = await getBusiness(businessId);
  const today = todayInTimezone(business.timezone);

  const [sold, unsku, rules, expenses, channelRows, orderCount] = await Promise.all([
    db.$queryRaw<SoldRow[]>(Prisma.sql`
      SELECT MAX(btrim(oi.sku)) AS sku, MAX(NULLIF(oi.title, '')) AS title, SUM(oi.quantity)::float8 AS units,
             SUM(oi.unit_price * oi.quantity - oi.discount_amount)::float8 AS revenue, MAX(o.order_date) AS last_sold
      FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE o.business_id = ${businessId} AND o.cancelled_at IS NULL AND oi.sku IS NOT NULL AND btrim(oi.sku) <> ''
      GROUP BY lower(btrim(oi.sku))
      ORDER BY revenue DESC, lower(btrim(oi.sku)) LIMIT ${MAX_SKUS}`),
    db.$queryRaw<{ lines: number; revenue: number }[]>(Prisma.sql`
      SELECT COUNT(*)::int AS lines, COALESCE(SUM(oi.unit_price * oi.quantity - oi.discount_amount), 0)::float8 AS revenue
      FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE o.business_id = ${businessId} AND o.cancelled_at IS NULL AND (oi.sku IS NULL OR btrim(oi.sku) = '')`),
    db.costRule.findMany({ where: { businessId }, orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }] }),
    db.expense.findMany({ where: { businessId }, orderBy: [{ date: "desc" }, { createdAt: "desc" }] }),
    db.$queryRaw<{ channel: string }[]>(Prisma.sql`
      SELECT DISTINCT btrim(source_channel) AS channel FROM orders
      WHERE business_id = ${businessId} AND source_channel IS NOT NULL AND btrim(source_channel) <> '' ORDER BY 1 LIMIT 30`),
    db.order.count({ where: { businessId } }),
  ]);

  const rows = rules.map(toRow);
  const bySeries = new Map<string, CostRuleRow[]>();
  for (const row of rows) {
    const key = seriesKeyOf(row);
    bySeries.set(key, [...(bySeries.get(key) ?? []), row]);
  }

  // SKU costs: one row per SKU that sold, then SKUs that have a cost but haven't sold.
  const skuRows = new Map<string, SkuCostRow>();
  const costOf = (sku: string): SkuCostRow => {
    const history = bySeries.get(seriesKeyOf({ costType: "cogs", scope: "sku", scopeRef: sku })) ?? [];
    const stored = history.map(asStored);
    const current = ruleOn(stored, today);
    const later = [...history].filter((row) => row.effectiveFrom > today).sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))[0];
    const last = current ? null : [...history].filter((row) => row.effectiveTo !== null && row.effectiveTo < today).sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0];
    const asRow = (rule: StoredRule | null): CostRuleRow | null => (rule ? (history.find((row) => row.id === rule.id) ?? null) : null);
    const currentRow = asRow(current);
    return {
      sku,
      title: null,
      units: 0,
      revenue: 0,
      lastSold: null,
      cost: currentRow ? { value: currentRow.value, since: currentRow.effectiveFrom, ruleId: currentRow.id, imported: currentRow.imported } : null,
      upcoming: later ? { value: later.value, from: later.effectiveFrom } : null,
      ended: last && last.effectiveTo ? { value: last.value, until: last.effectiveTo } : null,
      history,
    };
  };
  for (const row of sold) {
    skuRows.set(row.sku.toLowerCase(), { ...costOf(row.sku), title: row.title, units: f(row.units), revenue: f(row.revenue), lastSold: row.last_sold ? day(row.last_sold) : null });
  }
  for (const row of rows) {
    if (row.costType !== "cogs" || row.scope !== "sku" || !row.scopeRef) continue;
    const key = row.scopeRef.trim().toLowerCase();
    if (!skuRows.has(key)) skuRows.set(key, costOf(row.scopeRef));
  }

  const skus = [...skuRows.values()].sort(
    (a, b) => Number(b.revenue > 0) - Number(a.revenue > 0) || Number(a.cost !== null) - Number(b.cost !== null) || b.revenue - a.revenue || a.sku.localeCompare(b.sku),
  );

  const soldRows = skus.filter((row) => row.revenue > 0 || row.units > 0);
  const coverage: CostCoverage = {
    skusSold: soldRows.length,
    skusCosted: soldRows.filter((row) => row.cost !== null).length,
    revenue: soldRows.reduce((sum, row) => sum + row.revenue, 0),
    costedRevenue: soldRows.filter((row) => row.cost !== null).reduce((sum, row) => sum + row.revenue, 0),
    unskuedLines: f(unsku[0]?.lines),
    unskuedRevenue: f(unsku[0]?.revenue),
  };

  // Everything that isn't a SKU's own product cost, grouped into series.
  const series: CostSeries[] = [];
  for (const [key, periods] of bySeries) {
    const head = periods[0];
    if (head.costType === "cogs" && head.scope === "sku") continue;
    const newestFirst = [...periods].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
    const current = ruleOn(newestFirst.map(asStored), today);
    series.push({
      key,
      costType: head.costType,
      scope: head.scope,
      scopeRef: head.scopeRef,
      current: current ? (newestFirst.find((row) => row.id === current.id) ?? null) : null,
      periods: newestFirst,
    });
  }
  const order = (s: CostSeries) => `${s.costType === "cogs" ? "0" : "1"}${s.costType}|${s.scope === "global" ? "0" : "1"}|${s.scopeRef ?? ""}`;
  series.sort((a, b) => order(a).localeCompare(order(b)));

  return {
    today,
    skus,
    coverage,
    series,
    expenses: expenses.map((expense) => ({
      id: expense.id,
      category: expense.category,
      amount: Number(expense.amount),
      date: day(expense.date),
      endDate: expense.endDate ? day(expense.endDate) : null,
      recurrence: expense.recurrence,
      isFixed: expense.isFixed,
      note: expense.note,
    })),
    channels: channelRows.map((row) => row.channel),
    hasOrders: orderCount > 0,
  };
}
