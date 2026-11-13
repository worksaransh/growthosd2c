// Made-up stock files for the sample shop: Shopify's Inventory export and Prozo's stock report, built from the sample orders' own sales
// pace so every situation the Inventory screens describe is in the data: a SKU that is out, one about to run out, healthy ones, one with
// far too much, one that has stock and never sells, one that sells and has no stock figure at all, and one the store doesn't count.
// `stockTruth` works the same figures out one SKU at a time, with no database, so the screens' numbers can be checked against it.
import { SAMPLE_PRODUCTS } from "./catalog";
import { toCsv } from "./csv";
import type { SampleOrder } from "./shopify";
import { addDays, istDay } from "./time";

export type SampleStockRow = {
  sku: string;
  title: string;
  location: string;
  onHand: number;
  available: number;
  committed: number;
  incoming: number;
  unavailable: number;
};

/** A SKU with stock and no sales at all: dead stock. */
export const DEAD_SKU = { sku: "OLD-CLEARANCE-1", title: "Old Clearance Folder (discontinued)" };
/** The SKU that sells but has no stock row in either file. */
export const UNCOUNTED_SKU = "ACC-GEO-BOX";
/** The SKU Shopify writes "not stocked" for. */
export const NOT_STOCKED_SKU = "ACC-STP-MED";
/** Out of stock, and about to run out. */
export const OUT_SKU = "PEN-GEL-BLU";
export const LOW_SKU = "PEN-BAL-BLK";
export const EXCESS_SKU = "NT-STK-6";

export const WAREHOUSES = ["Delhi Warehouse", "Mumbai Warehouse"] as const;

/** Units of each SKU sold on orders that stood in the last `days` days up to `end`. */
export function unitsBySku(orders: readonly SampleOrder[], end: string, days: number): Map<string, number> {
  const start = addDays(end, -(days - 1));
  const units = new Map<string, number>();
  for (const order of orders) {
    const day = istDay(order.createdAt);
    if (order.cancelledAt || day < start || day > end) continue;
    for (const line of order.lines) units.set(line.product.sku.toLowerCase(), (units.get(line.product.sku.toLowerCase()) ?? 0) + line.quantity);
  }
  return units;
}

export const lastOrderDay = (orders: readonly SampleOrder[]): string => orders.reduce((latest, order) => (istDay(order.createdAt) > latest ? istDay(order.createdAt) : latest), "0000-00-00");

/** The stock on the shelf, one row per SKU and warehouse. How much of each is set from how fast it sells. */
export function generateStock(orders: readonly SampleOrder[]): SampleStockRow[] {
  const end = lastOrderDay(orders);
  const sold30 = unitsBySku(orders, end, 30);
  const rows: SampleStockRow[] = [];

  const add = (sku: string, title: string, available: number, committed = 0, unavailable = 0, incoming = 0, split = true) => {
    const onHand = available + committed + unavailable;
    if (!split || available + committed < 4) {
      rows.push({ sku, title, location: WAREHOUSES[0], onHand, available, committed, incoming, unavailable });
      return;
    }
    // Two warehouses, 60 / 40: the parts always add up to the whole.
    const [aA, aB] = [Math.round(available * 0.6), available - Math.round(available * 0.6)];
    const [cA, cB] = [Math.round(committed * 0.6), committed - Math.round(committed * 0.6)];
    const [uA, uB] = [Math.round(unavailable * 0.6), unavailable - Math.round(unavailable * 0.6)];
    const [iA, iB] = [Math.round(incoming * 0.6), incoming - Math.round(incoming * 0.6)];
    rows.push({ sku, title, location: WAREHOUSES[0], onHand: aA + cA + uA, available: aA, committed: cA, incoming: iA, unavailable: uA });
    rows.push({ sku, title, location: WAREHOUSES[1], onHand: aB + cB + uB, available: aB, committed: cB, incoming: iB, unavailable: uB });
  };

  // Days of cover each SKU is given, by what it is meant to show.
  const COVER: Record<string, number> = { "PEN-BAL-BLK": 4, "PEN-MRK-4": 10, "PEN-HLT-5": 30, "PEN-SKT-24": 38, "NB-A5-RUL": 45, "NB-A4-SPR": 25, "NT-STK-6": 260, "FLD-A4-5": 33, "DSK-ORG-1": 50 };
  for (const product of SAMPLE_PRODUCTS) {
    const velocity = (sold30.get(product.sku.toLowerCase()) ?? 0) / 30;
    if (product.sku === UNCOUNTED_SKU) continue;
    if (product.sku === NOT_STOCKED_SKU) continue; // written as "not stocked" in Shopify's file, absent from Prozo's
    if (product.sku === OUT_SKU) {
      add(product.sku, product.title, 0, 3, 1, 40, false);
      continue;
    }
    const days = COVER[product.sku] ?? 30;
    const available = Math.max(1, Math.round(velocity * days));
    add(product.sku, product.title, available, Math.round(velocity * 1.5), product.sku === "PEN-HLT-5" ? 6 : 0, product.sku === LOW_SKU ? 200 : 0);
  }
  add(DEAD_SKU.sku, DEAD_SKU.title, 120, 0, 0, 0);
  return rows;
}

// ── The files ──────────────────────────────────────────────────────────────────────────────────

export const SHOPIFY_INVENTORY_HEADERS = [
  "Handle",
  "Title",
  "Option1 Name",
  "Option1 Value",
  "Option2 Name",
  "Option2 Value",
  "Option3 Name",
  "Option3 Value",
  "SKU",
  "HS Code",
  "COO",
  "Location",
  "Bin name",
  "Incoming (not editable)",
  "Unavailable (not editable)",
  "Committed (not editable)",
  "Available (not editable)",
  "On hand (current)",
  "On hand (new)",
] as const;

const handleOf = (title: string): string => title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** Shopify's Inventory export: a row per variant and location, "not stocked" for a variant it doesn't count. */
export function shopifyInventoryCsv(rows: readonly SampleStockRow[]): string {
  const body: (string | number)[][] = rows.map((row) => [
    handleOf(row.title), row.title, "Title", "Default Title", "", "", "", "", row.sku, "", "", row.location, "", row.incoming, row.unavailable, row.committed, row.available, row.onHand, "",
  ]);
  const notStocked = SAMPLE_PRODUCTS.find((product) => product.sku === NOT_STOCKED_SKU)!;
  body.push([handleOf(notStocked.title), notStocked.title, "Title", "Default Title", "", "", "", "", notStocked.sku, "", "", WAREHOUSES[0], "", "not stocked", "not stocked", "not stocked", "not stocked", "not stocked", ""]);
  return toCsv(SHOPIFY_INVENTORY_HEADERS, body);
}

export const PROZO_STOCK_HEADERS = ["SKU Code", "Product Name", "Warehouse", "Total Quantity", "Available Quantity", "Reserved Quantity", "Damaged Quantity", "Inbound Quantity", "Snapshot Date"] as const;

/** Prozo's stock report as the app expects it (the column names are a best guess), dated `asOf`. */
export function prozoStockCsv(rows: readonly SampleStockRow[], asOf: string): string {
  return toCsv(PROZO_STOCK_HEADERS, rows.map((row) => [row.sku, row.title, row.location, row.onHand, row.available, row.committed, row.unavailable, row.incoming, asOf]));
}

// ── The figures, worked out one SKU at a time ──────────────────────────────────────────────────

export type SkuTruth = {
  sku: string;
  available: number;
  onHand: number;
  committed: number;
  incoming: number;
  units7: number;
  units30: number;
  velocity7: number;
  velocity30: number;
  /** Days of cover at the 30-day pace; null when nothing sold. */
  cover: number | null;
};

/** For each SKU in the stock rows (summed over warehouses) and each SKU that sold: stock now and sales pace to `end`. */
export function stockTruth(orders: readonly SampleOrder[], stock: readonly SampleStockRow[], end: string): Map<string, SkuTruth> {
  const sold7 = unitsBySku(orders, end, 7);
  const sold30 = unitsBySku(orders, end, 30);
  const out = new Map<string, SkuTruth>();
  const keys = new Set([...stock.map((row) => row.sku.toLowerCase()), ...sold30.keys()]);
  for (const key of keys) {
    const rows = stock.filter((row) => row.sku.toLowerCase() === key);
    const sum = (pick: (row: SampleStockRow) => number) => rows.reduce((total, row) => total + pick(row), 0);
    const units7 = sold7.get(key) ?? 0;
    const units30 = sold30.get(key) ?? 0;
    const available = sum((row) => row.available);
    out.set(key, {
      sku: rows[0]?.sku ?? SAMPLE_PRODUCTS.find((product) => product.sku.toLowerCase() === key)?.sku ?? key,
      available,
      onHand: sum((row) => row.onHand),
      committed: sum((row) => row.committed),
      incoming: sum((row) => row.incoming),
      units7,
      units30,
      velocity7: units7 / 7,
      velocity30: units30 / 30,
      cover: units30 > 0 ? available / (units30 / 30) : null,
    });
  }
  return out;
}
