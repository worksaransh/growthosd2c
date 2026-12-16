// Reads what the Inventory screens, downloads and alerts all stand on: the latest stock count, how fast each SKU has been selling, what each
// costs, and the thresholds the business set. One loader, so they cannot disagree. The stock used is the latest count of ONE source (the
// one counted most recently; Prozo, the warehouse's own count, when both are from the same day), never the two added together.
import { Prisma } from "@/generated/prisma/client";
import { currentSkuCosts } from "@/lib/costs/queries";
import { addDays, formatRange, todayInTimezone, type DateRange } from "@/lib/date-range";
import { db } from "@/lib/db";
import { missingSpans, rangeCoverage, type ImportCoverage } from "@/lib/metrics/coverage";
import { windowOf } from "@/lib/metrics/period";
import { orderCoverage } from "@/lib/metrics/sales";
import { DEFAULT_THRESHOLDS, WINDOW_LONG, WINDOW_SHORT, assembleSkus, sortByUrgency, stockAge, summarize, type Pace, type SkuRow, type StockSku, type StockSummary, type Thresholds } from "./analysis";

/** The rule keys the two stock thresholds are kept under (Alerts' own catalog lists them too). */
export const LOW_STOCK_KEY = "low_stock_days_min";
export const OVERSTOCK_KEY = "overstock_days_max";

export type StockSourceInfo = { source: string; asOf: string; inUse: boolean };

export type InventoryData = {
  /** Today, in the business's time zone. */
  today: string;
  /** The count the figures stand on; null when no stock file has been imported. */
  stock: { source: string; asOf: string; age: number } | null;
  /** The latest count of each source that has one. */
  sources: StockSourceInfo[];
  /** The days sales pace is measured over: the latest 30 days the orders cover. Null when no orders are imported. */
  paceWindow: DateRange | null;
  /** Whether orders for every one of those days are imported. If not, no SKU's pace is judged. */
  paceKnown: boolean;
  paceReason: string | null;
  /** The limits in use, and whether the business set them (otherwise the defaults sort SKUs into groups, and nothing alerts). */
  thresholds: Thresholds & { lowSet: boolean; overSet: boolean };
  /** Most urgent first. */
  rows: SkuRow[];
  summary: StockSummary;
  /**
   * Whether product costs were loaded: only for someone who may see them (Profitability). When false, every row's cost and value is null
   * and the screens and downloads leave the cost columns out, so a role without Profitability never sees what a product costs.
   */
  costsShown: boolean;
};

export type InventoryOptions = { withCosts?: boolean };

type StockRow = { sku: string; sku_key: string; title: string | null; location: string; on_hand: number | null; available: number | null; committed: number | null; incoming: number | null; unavailable: number | null; source: string; as_of_date: Date };
type SourceRow = { source: string; as_of: Date };
type PaceRow = { sku_key: string; sku: string; title: string | null; units7: number; units30: number; last_sold: Date | null };

const day = (value: Date): string => value.toISOString().slice(0, 10);

/** The latest count of each source, and which one the screens use: the most recent, Prozo first on a tie. */
async function stockSources(businessId: string): Promise<StockSourceInfo[]> {
  const rows = await db.$queryRaw<SourceRow[]>(Prisma.sql`
    SELECT source, MAX(as_of_date) AS as_of FROM stock_levels
    WHERE business_id = ${businessId} GROUP BY source`);
  const infos = rows.map((row) => ({ source: row.source, asOf: day(row.as_of), inUse: false }));
  infos.sort((a, b) => (a.asOf === b.asOf ? (a.source === "prozo" ? -1 : b.source === "prozo" ? 1 : 0) : a.asOf < b.asOf ? 1 : -1));
  if (infos[0]) infos[0].inUse = true;
  return infos;
}

async function stockRows(businessId: string, source: string, asOf: string): Promise<StockSku[]> {
  const rows = await db.$queryRaw<StockRow[]>(Prisma.sql`
    SELECT sku, sku_key, title, location, on_hand, available, committed, incoming, unavailable, source, as_of_date FROM stock_levels
    WHERE business_id = ${businessId} AND source = ${source} AND as_of_date = ${new Date(`${asOf}T00:00:00.000Z`)}
    ORDER BY sku_key, location`);
  const bySku = new Map<string, StockSku>();
  for (const row of rows) {
    const entry = bySku.get(row.sku_key) ?? { sku: row.sku, skuKey: row.sku_key, title: row.title, source: row.source, asOf, lines: [] };
    entry.title = entry.title ?? row.title;
    entry.lines.push({ location: row.location, onHand: row.on_hand, available: row.available, committed: row.committed, incoming: row.incoming, unavailable: row.unavailable });
    bySku.set(row.sku_key, entry);
  }
  return [...bySku.values()];
}

/** Units sold on orders that stood, per SKU, in the 7 and 30 days up to `to`. */
async function salesPace(businessId: string, to: string, timeZone: string): Promise<Map<string, Pace>> {
  const long = windowOf({ from: addDays(to, -(WINDOW_LONG - 1)), to }, timeZone);
  const short = windowOf({ from: addDays(to, -(WINDOW_SHORT - 1)), to }, timeZone);
  const rows = await db.$queryRaw<PaceRow[]>(Prisma.sql`
    SELECT lower(btrim(oi.sku)) AS sku_key, MAX(btrim(oi.sku)) AS sku, MAX(NULLIF(oi.title, '')) AS title,
           COALESCE(SUM(oi.quantity) FILTER (WHERE o.order_date >= ${short.start}), 0)::float8 AS units7,
           SUM(oi.quantity)::float8 AS units30, MAX(o.order_date) AS last_sold
    FROM order_items oi JOIN orders o ON o.id = oi.order_id
    WHERE o.business_id = ${businessId} AND o.cancelled_at IS NULL AND oi.sku IS NOT NULL AND btrim(oi.sku) <> ''
      AND o.order_date >= ${long.start} AND o.order_date < ${long.end}
    GROUP BY lower(btrim(oi.sku))`);
  return new Map(rows.map((row) => [row.sku_key, { units7: Number(row.units7), units30: Number(row.units30), lastSold: row.last_sold ? todayInTimezone(timeZone, row.last_sold) : null, title: row.title, sku: row.sku }]));
}

/** The limits the business set, if it set them. */
export async function stockThresholds(businessId: string): Promise<Thresholds & { lowSet: boolean; overSet: boolean }> {
  const rows = await db.businessRule.findMany({ where: { businessId, ruleKey: { in: [LOW_STOCK_KEY, OVERSTOCK_KEY] } }, select: { ruleKey: true, value: true } });
  const value = (key: string) => rows.find((row) => row.ruleKey === key);
  const low = value(LOW_STOCK_KEY);
  const over = value(OVERSTOCK_KEY);
  return {
    lowDays: low ? Number(low.value) : DEFAULT_THRESHOLDS.lowDays,
    overDays: over ? Number(over.value) : DEFAULT_THRESHOLDS.overDays,
    lowSet: low !== undefined,
    overSet: over !== undefined,
  };
}

function paceFacts(coverage: ImportCoverage): { window: DateRange | null; known: boolean; reason: string | null } {
  if (!coverage) return { window: null, known: false, reason: "No orders have been imported, so how fast each SKU sells isn't known." };
  const window = { from: addDays(coverage.to, -(WINDOW_LONG - 1)), to: coverage.to };
  if (rangeCoverage(window, coverage) === "complete") return { window, known: true, reason: null };
  const missing = missingSpans(window, coverage).map(formatRange).join(", ");
  return { window, known: false, reason: `Orders aren't imported for ${missing}, so how fast each SKU sells isn't known.` };
}

export async function loadInventory(businessId: string, timeZone: string, now: Date = new Date(), options: InventoryOptions = {}): Promise<InventoryData> {
  // Costs are opt-in: a caller that forgets to say gets none, rather than every role getting them.
  const withCosts = options.withCosts === true;
  const today = todayInTimezone(timeZone, now);
  const [sources, coverage, thresholds] = await Promise.all([stockSources(businessId), orderCoverage(businessId, timeZone), stockThresholds(businessId)]);
  const using = sources.find((info) => info.inUse) ?? null;
  const facts = paceFacts(coverage);

  const [stock, pace, costs] = await Promise.all([
    using ? stockRows(businessId, using.source, using.asOf) : Promise.resolve<StockSku[]>([]),
    facts.known && facts.window ? salesPace(businessId, facts.window.to, timeZone) : Promise.resolve(null),
    withCosts && (using || facts.known) ? currentSkuCosts(businessId, today) : Promise.resolve(new Map<string, number>()),
  ]);

  const rows = using || pace ? sortByUrgency(assembleSkus({ stock, pace, costs, thresholds })) : [];
  return {
    today,
    stock: using ? { source: using.source, asOf: using.asOf, age: stockAge(using.asOf, today) } : null,
    sources,
    paceWindow: facts.window,
    paceKnown: facts.known,
    paceReason: facts.reason,
    thresholds,
    rows,
    summary: summarize(rows),
    costsShown: withCosts,
  };
}
