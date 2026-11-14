// Works out, for every alert rule, the figure it watches: the same figure the screen shows, taken from the same loaders over the latest
// stretch of days the imported files cover. A window that ends "today" would call a week with no imported file a collapse, so each
// source's window ends on the last day that source has figures for (and a separate rule says when that day is getting old). A figure
// the screen itself labels Partial or Missing is reported as such, and the check leaves it alone.
import type { MetricsContext } from "@/lib/dashboard/context";
import { loadBlended } from "@/lib/dashboard/marketing-data";
import { loadInventory, type InventoryData } from "@/lib/inventory/data";
import { loadShipments } from "@/lib/dashboard/operations-data";
import { loadPayments } from "@/lib/dashboard/payments-data";
import { loadProfit } from "@/lib/dashboard/profit-data";
import { loadSales } from "@/lib/dashboard/sales-data";
import { DATA_STATUS_LABEL, type DataStatus } from "@/lib/data-status";
import { db } from "@/lib/db";
import { addDays, daysBetween, formatRange, type DateRange } from "@/lib/date-range";
import { intersectCoverage, missingSpans, type ImportCoverage } from "@/lib/metrics/coverage";
import type { KpiItem } from "@/lib/metrics/kpis";
import { adCoverage } from "@/lib/metrics/marketing";
import { shipmentCoverage } from "@/lib/metrics/operations";
import { paymentCoverage } from "@/lib/metrics/payments";
import { windowOf } from "@/lib/metrics/period";
import { orderCoverage } from "@/lib/metrics/sales";
import { RULES, type RuleDef, type RuleKey } from "./rules";

export type Measured = {
  /** What a rule about several things is about here (a data source); null for a rule about one thing. */
  entity: { ref: string; label: string } | null;
  /** In the unit of the tile the screen shows it on (a percent tile holds a fraction). Null when it can't be worked out. */
  value: number | null;
  /** The same figure for the period before, only when both periods are whole. */
  previous: number | null;
  /** The things behind a lowest or highest figure (SKUs), the most extreme first. */
  items?: { label: string; value: number }[];
  status: DataStatus;
  /** Why there is no usable figure. */
  reason: string | null;
  window: DateRange | null;
  compare: DateRange | null;
};

/** The figures a check can stand on: worked out from whole, imported days. */
// A figure that disagrees with its source (mismatch) is not trusted: an alert on it could be an alert about the dashboard's error.
export const TRUSTED: readonly DataStatus[] = ["verified", "actual", "calculated", "estimated"];
export const isTrusted = (measured: Measured): boolean => measured.value !== null && TRUSTED.includes(measured.status);

type Tiles = Record<string, KpiItem>;

const NONE = (reason: string, entity: Measured["entity"] = null): Measured => ({ entity, value: null, previous: null, status: "missing", reason, window: null, compare: null });

const spansText = (spans: readonly DateRange[]) => spans.map((span) => formatRange(span)).join(", ");

type Coverages = { orders: ImportCoverage; ads: ImportCoverage; meta: ImportCoverage; google: ImportCoverage; shipments: ImportCoverage; payments: ImportCoverage; stock: ImportCoverage };

/** The days a stock count was taken on: the first and last count. */
async function stockCoverage(businessId: string): Promise<ImportCoverage> {
  const [row] = await db.$queryRaw<{ first: Date | null; last: Date | null }[]>`SELECT MIN(as_of_date) AS first, MAX(as_of_date) AS last FROM stock_levels WHERE business_id = ${businessId}`;
  if (!row || !row.first || !row.last) return null;
  return { from: row.first.toISOString().slice(0, 10), to: row.last.toISOString().slice(0, 10), gaps: [] };
}

async function readCoverages(businessId: string, timeZone: string): Promise<Coverages> {
  const [orders, ads, meta, google, shipments, payments, stock] = await Promise.all([
    orderCoverage(businessId, timeZone),
    adCoverage(businessId),
    adCoverage(businessId, ["meta"]),
    adCoverage(businessId, ["google"]),
    shipmentCoverage(businessId, timeZone),
    paymentCoverage(businessId, timeZone),
    stockCoverage(businessId),
  ]);
  return { orders, ads, meta, google, shipments, payments, stock };
}

/** The coverage a rule's window has to sit inside: the days its source (or every source it blends) has figures for. Null when there are none to speak of. */
function coverageFor(def: RuleDef, c: Coverages): ImportCoverage {
  switch (def.source) {
    case "sales":
    case "profit":
      return c.orders;
    case "shipments":
      return c.shipments;
    case "payments":
      return c.payments;
    // Ad spend alone needs only the ad reports; MER and CAC need the orders too, on days both cover.
    case "blended":
      if (def.tile === "ad_spend") return c.ads;
      return c.orders && c.ads ? intersectCoverage([c.orders, c.ads]) : null;
    case "inventory":
    case "freshness":
      return null;
  }
}

/** Why a rule has no window at all: which file is missing, or that the files share no days. */
function noCoverageReason(def: RuleDef, c: Coverages): string {
  switch (def.source) {
    case "sales":
    case "profit":
      return "No Shopify orders have been imported yet.";
    case "shipments":
      return "No Prozo shipments have been imported yet.";
    case "payments":
      return "No PayU payments have been imported yet.";
    case "blended":
      if (!c.ads) return "No ad reports have been imported yet.";
      if (def.tile === "ad_spend") return "No ad reports have been imported yet.";
      return !c.orders ? "No Shopify orders have been imported yet." : "The imported orders and ad reports have no days in common.";
    case "inventory":
      return "No stock file has been imported yet.";
    case "freshness":
      return "Nothing is imported.";
  }
}

/** The most recent `days` days that coverage reaches, and the same number of days before them. */
export function windowsOf(coverage: NonNullable<ImportCoverage>, days: number): { window: DateRange; compare: DateRange } {
  const window = { from: addDays(coverage.to, -(days - 1)), to: coverage.to };
  return { window, compare: { from: addDays(window.from, -days), to: addDays(window.from, -1) } };
}

/** Measures every rule. Each loader runs once per window, however many rules read it. */
export async function measureRules(businessId: string, timeZone: string, today: string): Promise<Map<RuleKey, Measured[]>> {
  const coverages = await readCoverages(businessId, timeZone);
  const loads = new Map<string, Promise<Tiles>>();
  // Both stock rules read the same inventory: load it once per check. (Costs are never part of an alert, so none are loaded.)
  let inventory: Promise<InventoryData> | null = null;
  const inventoryOnce = () => (inventory ??= loadInventory(businessId, timeZone));

  const tilesFor = (def: RuleDef, window: DateRange, compare: DateRange): Promise<Tiles> => {
    const key = `${def.source}|${window.from}|${window.to}`;
    let load = loads.get(key);
    if (!load) {
      const ctx: MetricsContext = { user: { businessId }, timeZone, scope: { range: window, compare }, current: windowOf(window, timeZone), previous: windowOf(compare, timeZone) };
      const run = {
        sales: () => loadSales(ctx),
        blended: () => loadBlended(ctx),
        shipments: () => loadShipments(ctx),
        payments: () => loadPayments(ctx),
        profit: () => loadProfit(ctx),
        inventory: () => Promise.reject(new Error("Stock cover has no tiles")),
        freshness: () => Promise.reject(new Error("Data age has no tiles")),
      }[def.source];
      load = run().then((data) => data.tiles);
      loads.set(key, load);
    }
    return load;
  };

  async function measure(def: RuleDef): Promise<Measured[]> {
    if (def.source === "freshness") return freshness(coverages, today);
    if (def.source === "inventory") return stockCover(def, await inventoryOnce());
    const coverage = coverageFor(def, coverages);
    if (!coverage) return [NONE(noCoverageReason(def, coverages))];
    const { window, compare } = windowsOf(coverage, def.days);
    const tile = (await tilesFor(def, window, compare))[def.tile];
    if (!tile) return [NONE(`${def.subject} isn't one of the figures this screen works out.`)];
    const absent = missingSpans(window, coverage);
    const reason = tile.value !== null && TRUSTED.includes(tile.status) ? null : absent.length > 0 ? `No data is imported for ${spansText(absent)}.` : (tile.reason ?? `Its screen labels this figure ${DATA_STATUS_LABEL[tile.status]}.`);
    return [{ entity: null, value: tile.value, previous: tile.previous, status: tile.status, reason, window, compare }];
  }

  const entries = await Promise.all(RULES.map(async (def) => [def.key, await measure(def)] as const));
  return new Map(entries);
}

/** How long ago each source's latest day is. A source nothing was imported from has no age: there is nothing to go stale. */
function freshness(c: Coverages, today: string): Measured[] {
  const sources: { ref: string; label: string; coverage: ImportCoverage }[] = [
    { ref: "orders", label: "Shopify orders", coverage: c.orders },
    { ref: "meta", label: "Meta Ads", coverage: c.meta },
    { ref: "google", label: "Google Ads", coverage: c.google },
    { ref: "shipments", label: "Prozo shipments", coverage: c.shipments },
    { ref: "payments", label: "PayU payments", coverage: c.payments },
    { ref: "stock", label: "Stock count", coverage: c.stock },
  ];
  return sources.map(({ ref, label, coverage }): Measured => {
    const entity = { ref: `source:${ref}`, label };
    if (!coverage) return NONE(`Nothing from ${label} is imported.`, entity);
    return { entity, value: Math.max(0, daysBetween(coverage.to, today)), previous: null, status: "actual", reason: null, window: { from: coverage.from, to: coverage.to }, compare: null };
  });
}

/**
 * The lowest and the highest stock cover over the SKUs that are in stock and selling, with the SKUs behind each, taken from the same
 * loader the Inventory screens use. A SKU that sells and is out of stock has 0 days of cover (it is the lowest there is); one with stock
 * and no sales has no cover to speak of and is not part of either figure.
 */
function stockCover(def: RuleDef, data: InventoryData): Measured[] {
  const window = data.paceWindow;
  const gone = (reason: string): Measured[] => [{ entity: null, value: null, previous: null, status: "missing", reason, window, compare: null }];
  if (!data.stock) return gone("No stock file has been imported yet.");
  if (!data.paceKnown) return gone(data.paceReason ?? "How fast each SKU sells isn't known.");

  const covers = data.rows
    .filter((row) => row.cover !== null && (row.status === "out" ? (row.units30 ?? 0) > 0 : row.status === "low" || row.status === "healthy" || row.status === "excess"))
    .map((row) => ({ label: row.sku, value: row.cover as number }));
  if (covers.length === 0) return gone("No SKU that is in stock has sold in the latest 30 days, so there is no stock cover to measure.");
  const items = (def.bound === "below" ? [...covers].sort((a, b) => a.value - b.value) : [...covers].sort((a, b) => b.value - a.value)).slice(0, 200);
  return [{ entity: null, value: items[0].value, previous: null, items, status: "calculated", reason: null, window, compare: null }];
}
