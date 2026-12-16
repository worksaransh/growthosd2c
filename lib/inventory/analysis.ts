// What stock and sales say together, SKU by SKU. Pure: no database, so every rule is tested on its own and the screens, the downloads and
// the alerts all read the same figures. Nothing here is a fact about the future: a projected stockout date is an ESTIMATE from the
// recent sales pace, and says so.
import { addDays, daysBetween } from "@/lib/date-range";

// ── Stock ──────────────────────────────────────────────────────────────────────────────────────

/** One SKU at one place, as a stock file said it. A quantity the file doesn't carry is null, never zero. */
export type StockLine = {
  location: string;
  onHand: number | null;
  available: number | null;
  committed: number | null;
  incoming: number | null;
  unavailable: number | null;
};

export type StockSku = { sku: string; skuKey: string; title: string | null; source: string; asOf: string; lines: StockLine[] };

/** What can be sold now: the file's Available, or on hand less what is held for orders and what is damaged. Null when neither is known. */
export function sellable(line: StockLine): number | null {
  if (line.available !== null) return line.available;
  if (line.onHand !== null) return line.onHand - (line.committed ?? 0) - (line.unavailable ?? 0);
  return null;
}

export type StockTotals = { onHand: number | null; sellable: number | null; committed: number | null; incoming: number | null; unavailable: number | null; partial: boolean };

const sumKnown = (values: (number | null)[]): number | null => (values.every((value) => value === null) ? null : values.reduce<number>((total, value) => total + (value ?? 0), 0));

/** A SKU's stock added up over its places. `partial` when some place doesn't say how many can be sold, so the total may be short. */
export function totalsOf(lines: readonly StockLine[]): StockTotals {
  const sellables = lines.map(sellable);
  return {
    onHand: sumKnown(lines.map((line) => line.onHand)),
    sellable: sumKnown(sellables),
    committed: sumKnown(lines.map((line) => line.committed)),
    incoming: sumKnown(lines.map((line) => line.incoming)),
    unavailable: sumKnown(lines.map((line) => line.unavailable)),
    partial: sellables.some((value) => value === null) && sellables.some((value) => value !== null),
  };
}

// ── Sales pace ─────────────────────────────────────────────────────────────────────────────────

/** Units sold on orders that stood, in the latest 7 and 30 days the orders cover. */
export type Pace = { units7: number; units30: number; lastSold: string | null; title: string | null; sku: string };

export const WINDOW_SHORT = 7;
export const WINDOW_LONG = 30;

// ── Judging ────────────────────────────────────────────────────────────────────────────────────

export type Thresholds = { lowDays: number; overDays: number };
/** Used to sort SKUs into the groups below until a business sets its own; shown beside the groups so they are never a hidden opinion. */
export const DEFAULT_THRESHOLDS: Thresholds = { lowDays: 14, overDays: 90 };

export type StockStatus = "out" | "low" | "healthy" | "excess" | "dead" | "unknown" | "no_stock_figure";

export const STATUS_LABEL: Record<StockStatus, string> = {
  out: "Out of stock",
  low: "Running low",
  healthy: "Healthy",
  excess: "Too much",
  dead: "No sales",
  unknown: "Can't tell",
  no_stock_figure: "No stock figure",
};

/** Most urgent first. */
export const STATUS_ORDER: readonly StockStatus[] = ["out", "low", "no_stock_figure", "unknown", "dead", "excess", "healthy"];

export type Judgement = { status: StockStatus; cover: number | null; reason: string | null };

/**
 * Where a SKU stands. `pace` is null when the orders for the days measured aren't all imported, so the pace isn't known.
 * Days of cover = what can be sold ÷ units sold a day over the latest 30 days. The limits are compared with the days as they are SHOWN
 * (a whole number), the same way the alerts compare them, so a SKU listed as "running low" is never one an alert calls fine: 13.6 days
 * reads as 14, which is not under a limit of 14.
 */
export function judge(sellableUnits: number | null, pace: Pace | null, thresholds: Thresholds): Judgement {
  if (sellableUnits === null) return { status: "unknown", cover: null, reason: "The stock file doesn't say how many can be sold." };
  if (sellableUnits <= 0) return { status: "out", cover: 0, reason: null };
  if (pace === null) return { status: "unknown", cover: null, reason: "Orders for the latest 30 days aren't all imported, so the sales pace isn't known." };
  if (pace.units30 <= 0) return { status: "dead", cover: null, reason: "Nothing sold in the latest 30 days." };
  const cover = sellableUnits / (pace.units30 / WINDOW_LONG);
  const shown = Math.round(cover);
  if (shown < thresholds.lowDays) return { status: "low", cover, reason: null };
  if (shown > thresholds.overDays) return { status: "excess", cover, reason: null };
  return { status: "healthy", cover, reason: null };
}

// ── Forecast ───────────────────────────────────────────────────────────────────────────────────

export type ScenarioName = "slow" | "normal" | "fast";

export type Scenario = {
  name: ScenarioName;
  /** Units a day this scenario assumes; null when the SKU isn't selling at that pace. */
  perDay: number | null;
  /** Days the stock lasts from the stock day; null when nothing is projected to run out. */
  days: number | null;
  /** The day it runs out (the stock day plus the whole days it lasts); null when nothing is projected to. */
  outOn: string | null;
  /** Set when it is selling at this pace but the stock would last more than ten years: no date is given (and none is believable). */
  beyond?: true;
};

/** Past this many days no date is projected: the pace is a month's sales, and ten years of it is not a forecast. */
export const MAX_FORECAST_DAYS = 3650;

export const SCENARIO_LABEL: Record<ScenarioName, string> = { slow: "Slower sales", normal: "Usual pace", fast: "Faster sales" };

/**
 * Three projections of when stock runs out, from the 7- and 30-day sales pace: the slower of the two, the 30-day pace, and the faster
 * of the two. It assumes the recent pace carries on (no season, no promotion, no restock) and starts from the day the stock was counted.
 */
export function forecast(sellableUnits: number | null, asOf: string, pace: Pace | null): Scenario[] {
  const names: ScenarioName[] = ["slow", "normal", "fast"];
  if (sellableUnits === null || pace === null) return names.map((name) => ({ name, perDay: null, days: null, outOn: null }));
  const v7 = pace.units7 / WINDOW_SHORT;
  const v30 = pace.units30 / WINDOW_LONG;
  const perDay: Record<ScenarioName, number> = { slow: Math.min(v7, v30), normal: v30, fast: Math.max(v7, v30) };
  return names.map((name) => {
    const rate = perDay[name];
    if (sellableUnits <= 0) return { name, perDay: rate > 0 ? rate : null, days: 0, outOn: asOf };
    if (rate <= 0) return { name, perDay: null, days: null, outOn: null };
    const days = sellableUnits / rate;
    if (days > MAX_FORECAST_DAYS) return { name, perDay: rate, days: null, outOn: null, beyond: true as const };
    return { name, perDay: rate, days, outOn: addDays(asOf, Math.floor(days)) };
  });
}

// ── Putting it together ────────────────────────────────────────────────────────────────────────

export type SkuRow = {
  sku: string;
  skuKey: string;
  title: string | null;
  status: StockStatus;
  reason: string | null;
  source: string | null;
  asOf: string | null;
  onHand: number | null;
  sellable: number | null;
  committed: number | null;
  incoming: number | null;
  unavailable: number | null;
  /** Some place doesn't say how many can be sold, so `sellable` may be short. */
  partial: boolean;
  locations: { location: string; onHand: number | null; sellable: number | null }[];
  units7: number | null;
  units30: number | null;
  velocity7: number | null;
  velocity30: number | null;
  cover: number | null;
  lastSold: string | null;
  /** Cost per unit today (Cost Master), when there is one. */
  cost: number | null;
  /** Units on hand (or sellable, when on hand isn't given) at cost. */
  value: number | null;
  forecast: Scenario[];
};

export type AssembleInput = {
  stock: readonly StockSku[];
  /** Sales by SKU key; null when the orders for the days measured aren't all imported. */
  pace: ReadonlyMap<string, Pace> | null;
  costs: ReadonlyMap<string, number>;
  thresholds: Thresholds;
};

const paceOf = (pace: ReadonlyMap<string, Pace> | null, key: string): Pace | null =>
  pace === null ? null : (pace.get(key) ?? { units7: 0, units30: 0, lastSold: null, title: null, sku: key });

/** Every SKU that has a stock figure or has sold, with where it stands. */
export function assembleSkus({ stock, pace, costs, thresholds }: AssembleInput): SkuRow[] {
  const rows: SkuRow[] = [];
  const seen = new Set<string>();

  for (const entry of stock) {
    seen.add(entry.skuKey);
    const totals = totalsOf(entry.lines);
    const sold = paceOf(pace, entry.skuKey);
    const verdict = judge(totals.sellable, sold, thresholds);
    const cost = costs.get(entry.skuKey) ?? null;
    const units = totals.onHand ?? totals.sellable;
    rows.push({
      sku: entry.sku,
      skuKey: entry.skuKey,
      title: entry.title ?? sold?.title ?? null,
      status: verdict.status,
      reason: verdict.reason,
      source: entry.source,
      asOf: entry.asOf,
      onHand: totals.onHand,
      sellable: totals.sellable,
      committed: totals.committed,
      incoming: totals.incoming,
      unavailable: totals.unavailable,
      partial: totals.partial,
      locations: entry.lines.map((line) => ({ location: line.location, onHand: line.onHand, sellable: sellable(line) })),
      units7: sold ? sold.units7 : null,
      units30: sold ? sold.units30 : null,
      velocity7: sold ? sold.units7 / WINDOW_SHORT : null,
      velocity30: sold ? sold.units30 / WINDOW_LONG : null,
      cover: verdict.cover,
      lastSold: sold?.lastSold ?? null,
      cost,
      value: cost !== null && units !== null ? Math.round(Math.max(0, units) * cost * 100) / 100 : null,
      forecast: forecast(totals.sellable, entry.asOf, sold),
    });
  }

  // A SKU that sells and appears in no stock file: a gap in the data, said as one.
  if (pace) {
    for (const [key, sold] of pace) {
      if (seen.has(key) || sold.units30 <= 0) continue;
      rows.push({
        sku: sold.sku, skuKey: key, title: sold.title, status: "no_stock_figure", reason: "It sold in the latest 30 days but no stock file lists it.",
        source: null, asOf: null, onHand: null, sellable: null, committed: null, incoming: null, unavailable: null, partial: false, locations: [],
        units7: sold.units7, units30: sold.units30, velocity7: sold.units7 / WINDOW_SHORT, velocity30: sold.units30 / WINDOW_LONG, cover: null, lastSold: sold.lastSold,
        cost: costs.get(key) ?? null, value: null, forecast: forecast(null, "", sold),
      });
    }
  }
  return rows;
}

/** Most urgent first; within a group the fewest days of cover first, then by SKU. */
export function sortByUrgency(rows: readonly SkuRow[]): SkuRow[] {
  return [...rows].sort((a, b) => {
    const byStatus = STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status);
    if (byStatus !== 0) return byStatus;
    const coverA = a.cover ?? Number.POSITIVE_INFINITY;
    const coverB = b.cover ?? Number.POSITIVE_INFINITY;
    if (coverA !== coverB) return coverA - coverB;
    return a.skuKey < b.skuKey ? -1 : a.skuKey > b.skuKey ? 1 : 0;
  });
}

export type StockSummary = {
  skus: number;
  byStatus: Record<StockStatus, number>;
  /** Each total is over the SKUs that reported that quantity; a SKU counted below zero adds nothing (see `oversold`). */
  onHand: number;
  sellable: number;
  committed: number;
  incoming: number;
  /** How many of the stocked SKUs reported each quantity. A total over none of them is "not reported", never zero. */
  reported: { onHand: number; sellable: number; committed: number; incoming: number };
  /** Stocked SKUs whose count or availability is below zero (more was sold than counted); they count as zero in the totals, not as a debt against the other SKUs. */
  oversold: number;
  /** Stock value at cost, over the SKUs that have a cost. */
  value: number;
  /** How many stocked SKUs have a cost (the value counts only those). */
  valued: number;
  stocked: number;
};

/** The totals the Stock Overview shows, over SKUs that have a stock figure (a SKU with none adds nothing to a quantity). */
export function summarize(rows: readonly SkuRow[]): StockSummary {
  const byStatus = Object.fromEntries(STATUS_ORDER.map((status) => [status, 0])) as Record<StockStatus, number>;
  const summary: StockSummary = {
    skus: rows.length,
    byStatus,
    onHand: 0,
    sellable: 0,
    committed: 0,
    incoming: 0,
    reported: { onHand: 0, sellable: 0, committed: 0, incoming: 0 },
    oversold: 0,
    value: 0,
    valued: 0,
    stocked: 0,
  };
  for (const row of rows) {
    byStatus[row.status] += 1;
    if (row.source === null) continue;
    summary.stocked += 1;
    if ((row.onHand ?? 0) < 0 || (row.sellable ?? 0) < 0) summary.oversold += 1;
    const add = (field: "onHand" | "sellable" | "committed" | "incoming", value: number | null) => {
      if (value === null) return;
      summary.reported[field] += 1;
      summary[field] += Math.max(0, value);
    };
    add("onHand", row.onHand);
    add("sellable", row.sellable);
    add("committed", row.committed);
    add("incoming", row.incoming);
    if (row.value !== null) {
      summary.value += row.value;
      summary.valued += 1;
    }
  }
  summary.value = Math.round(summary.value * 100) / 100;
  return summary;
}

/** How old the stock count is, in days, on `today`. */
export const stockAge = (asOf: string, today: string): number => Math.max(0, daysBetween(asOf, today));
