// Stock files: how many of each SKU there are, and where. Two importers share everything here:
//   - Shopify's Inventory export (Products → Inventory → Export): one row per variant per location, with Available, Committed,
//     Unavailable, Incoming and On hand. A store that doesn't track a variant writes "not stocked": that row says nothing about
//     stock, so it is left out (and counted) rather than loaded as zero.
//   - Prozo's stock report (the warehouse's own count): its column names are a best guess; the mapping step is the safety net.
//
// A row is a snapshot of one SKU at one place on one day. A stock file carries no date of its own (unless it has a date
// column), so a row is dated the day it was imported, in the business's time zone; importing a newer file never overwrites an
// older day, so the history of what was in stock is kept. A quantity the file doesn't carry is stored as "not reported" (null),
// never zero. Rows are matched to sales by SKU (lower-cased and trimmed), never by name.
import type { Prisma } from "@/generated/prisma/client";
import { todayInTimezone } from "@/lib/date-range";
import { Ledger, chunk, clearEffects, effectsOf, snapshot } from "../ledger";
import type { FieldDef, ImportDefinition, LoadProblem, MappedRecord, NormalizeContext, NormalizeResult, NormalizeRow, RowIssue } from "../types";

export const QUANTITIES = ["on_hand", "available", "committed", "incoming", "unavailable"] as const;
type QuantityKey = (typeof QUANTITIES)[number];

// Quantities are read as text, not as typed integers, because Shopify writes "not stocked" in them.
export const SHOPIFY_INVENTORY_FIELDS: FieldDef[] = [
  { key: "sku", label: "SKU", type: "string", required: true, aliases: ["sku", "variant sku", "item sku"] },
  { key: "title", label: "Product name", type: "string", aliases: ["title", "product title", "product name"] },
  { key: "location", label: "Location", type: "string", aliases: ["location", "location name", "warehouse", "inventory location"] },
  { key: "available", label: "Available", type: "string", required: true, aliases: ["available not editable", "available (not editable)", "available", "available quantity", "sellable"] },
  { key: "committed", label: "Committed", type: "string", aliases: ["committed not editable", "committed (not editable)", "committed", "reserved"] },
  { key: "unavailable", label: "Unavailable", type: "string", aliases: ["unavailable not editable", "unavailable (not editable)", "unavailable"] },
  { key: "incoming", label: "Incoming", type: "string", aliases: ["incoming not editable", "incoming (not editable)", "incoming", "inbound"] },
  { key: "on_hand", label: "On hand", type: "string", aliases: ["on hand current", "on hand (current)", "on hand", "on-hand"] },
];

export const PROZO_STOCK_FIELDS: FieldDef[] = [
  { key: "sku", label: "SKU", type: "string", required: true, aliases: ["sku", "sku code", "sku id", "item sku", "product sku", "item code", "product code", "seller sku", "client sku"] },
  { key: "title", label: "Product name", type: "string", aliases: ["product name", "item name", "sku name", "title", "description", "product description", "item description"] },
  { key: "location", label: "Warehouse", type: "string", aliases: ["warehouse", "warehouse name", "facility", "facility name", "fulfilment center", "fulfillment center", "fulfilment centre", "location", "center", "centre", "warehouse code"] },
  { key: "on_hand", label: "Total quantity (on hand)", type: "string", required: true, aliases: ["total quantity", "total qty", "total stock", "on hand", "on hand quantity", "on hand qty", "physical quantity", "physical stock", "inventory", "inventory quantity", "stock quantity", "stock", "quantity", "qty"] },
  { key: "available", label: "Available (sellable)", type: "string", aliases: ["available quantity", "available qty", "available stock", "available", "sellable quantity", "sellable qty", "sellable stock", "saleable quantity", "good quantity", "good stock", "unreserved quantity"] },
  { key: "committed", label: "Reserved", type: "string", aliases: ["reserved quantity", "reserved qty", "reserved", "allocated quantity", "allocated", "blocked quantity", "committed quantity", "locked quantity", "open order quantity"] },
  { key: "unavailable", label: "Damaged or unsellable", type: "string", aliases: ["damaged quantity", "damaged qty", "damaged", "defective quantity", "unsellable quantity", "expired quantity", "quarantine quantity", "unavailable quantity", "bad stock"] },
  { key: "incoming", label: "Inbound", type: "string", aliases: ["inbound quantity", "inbound qty", "inbound", "in transit quantity", "in transit", "incoming quantity", "inward pending", "expected quantity", "pending inbound", "po quantity"] },
  { key: "as_of", label: "Stock as of", type: "date", aliases: ["snapshot date", "as of date", "as on date", "as on", "stock date", "inventory date", "report date", "date", "stock as of"] },
];

// ── Reading rows ───────────────────────────────────────────────────────────────────────────────

/** An SKU that Excel has turned into scientific notation ("1.2E+12") has lost its digits and would match nothing. */
const MANGLED_SKU = /^[\d.,]+e[+-]?\d+$/i;
/** What a store writes where it doesn't keep count of a variant. */
const NOT_TRACKED = /^(not stocked|not tracked|not tracking|untracked|n\/?a|--?|—)$/i;
// No SKU has a hundred million units: a figure that size is a barcode, a phone number or a price in the wrong column.
export const MAX_QUANTITY = 100_000_000;

export type Quantity = { kind: "number"; value: number } | { kind: "blank" } | { kind: "not_tracked" } | { kind: "invalid"; text: string };

export function parseQuantity(raw: MappedRecord[string] | undefined): Quantity {
  if (raw === null || raw === undefined) return { kind: "blank" };
  if (typeof raw === "boolean" || typeof raw === "object") return { kind: "invalid", text: typeof raw === "object" ? raw.date : String(raw) };
  if (typeof raw === "number") return Number.isInteger(raw) && Math.abs(raw) <= MAX_QUANTITY ? { kind: "number", value: raw } : { kind: "invalid", text: String(raw) };
  const text = String(raw).trim();
  if (text === "") return { kind: "blank" };
  if (NOT_TRACKED.test(text)) return { kind: "not_tracked" };
  // Thousands separators and the ".0" a spreadsheet adds to a whole number are fine; a fraction of a unit is not.
  const cleaned = text.replace(/,/g, "").replace(/\.0+$/, "");
  if (!/^[+-]?\d+$/.test(cleaned)) return { kind: "invalid", text: text.slice(0, 40) };
  const value = Number(cleaned);
  return Math.abs(value) <= MAX_QUANTITY ? { kind: "number", value } : { kind: "invalid", text: text.slice(0, 40) };
}

const textOf = (record: MappedRecord, key: string): string | null => {
  const value = record[key];
  if (value === null || value === undefined) return null;
  const text = (typeof value === "object" ? value.date : String(value)).replace(/^'+/, "").trim();
  return text === "" ? null : text;
};

const LABEL: Record<QuantityKey, string> = { on_hand: "On hand", available: "Available", committed: "Committed", incoming: "Incoming", unavailable: "Unavailable" };

/** The count's own date, when the file gives one. */
const asOfOf = (record: MappedRecord): string | null => {
  const value = record.as_of;
  return value !== null && value !== undefined && typeof value === "object" ? value.date : null;
};

const FUTURE_DATE = (asOf: string) =>
  `This count is dated ${asOf}, which is after today. Stock can't be counted in the future: check the date, or how its day and month were read (the import's date settings).`;

/**
 * Rules that can only be judged once the row is read: a quantity that isn't a whole number, a damaged SKU, a negative count, a count dated
 * after today, a row that says nothing.
 */
export function checkStockRow(record: MappedRecord, info?: { today: string }): RowIssue[] {
  const issues: RowIssue[] = [];
  const sku = textOf(record, "sku");
  // A count dated in the future would become "the latest count" and hide every real one after it, so it is refused.
  const asOf = asOfOf(record);
  if (info && asOf !== null && asOf > info.today) {
    issues.push({ code: "future_stock_date", severity: "error", field: "as_of", message: FUTURE_DATE(asOf), value: asOf });
  }
  if (sku !== null && MANGLED_SKU.test(sku)) {
    issues.push({
      code: "mangled_sku",
      severity: "error",
      field: "sku",
      message: "This SKU looks like Excel turned it into a number (such as 1.2E+12), so its digits are lost. Export the file again and import the CSV without opening it in Excel, or format the SKU column as text.",
      value: sku.slice(0, 40),
    });
  }

  let numbers = 0;
  let negative = false;
  for (const key of QUANTITIES) {
    const quantity = parseQuantity(record[key]);
    if (quantity.kind === "invalid") {
      issues.push({ code: "bad_quantity", severity: "error", field: key, message: `${LABEL[key]} must be a whole number of units, not "${quantity.text}".`, value: quantity.text });
    } else if (quantity.kind === "number") {
      numbers += 1;
      if (quantity.value < 0) negative = true;
    }
  }
  if (negative) {
    issues.push({ code: "negative_stock", severity: "warning", message: "A quantity here is negative. Shopify allows that when more was sold than counted; it is loaded as written." });
  }
  if (numbers === 0 && sku !== null && !issues.some((issue) => issue.severity === "error")) {
    issues.push({ code: "no_quantity", severity: "warning", message: "No quantity on this row (a store writes \"not stocked\" for a variant it doesn't count), so it says nothing about stock and is left out." });
  }
  return issues;
}

// ── Loading ────────────────────────────────────────────────────────────────────────────────────

export type StockDraft = {
  sku: string;
  skuKey: string;
  title: string | null;
  location: string;
  onHand: number | null;
  available: number | null;
  committed: number | null;
  incoming: number | null;
  unavailable: number | null;
  asOf: string;
  firstRow: number;
};

const numberOrNull = (record: MappedRecord, key: QuantityKey): number | null => {
  const quantity = parseQuantity(record[key]);
  return quantity.kind === "number" ? quantity.value : null;
};

/** The SKU as the file wrote it, minus the apostrophe a spreadsheet adds to keep leading zeros. */
const cleanSku = (value: string): string => value.replace(/^'+/, "").trim();
export const skuKeyOf = (sku: string): string => cleanSku(sku).toLowerCase();

/**
 * One draft per SKU, place and day. A row that names no SKU, or says nothing about stock, is left out; a SKU that appears twice for the
 * same place and day keeps its first row and reports the repeat.
 */
export function buildStockDrafts(rows: NormalizeRow[], today: string): { drafts: StockDraft[]; problems: LoadProblem[]; notTracked: number } {
  const seen = new Map<string, StockDraft>();
  const problems: LoadProblem[] = [];
  let notTracked = 0;
  for (const { rowNumber, record } of rows) {
    const rawSku = textOf(record, "sku");
    if (rawSku === null) continue;
    const sku = cleanSku(rawSku);
    const quantities = QUANTITIES.map((key) => numberOrNull(record, key));
    if (quantities.every((value) => value === null)) {
      notTracked += 1;
      continue;
    }
    const asOf = asOfOf(record) ?? today;
    if (asOf > today) {
      // Refused at the checking step already; this is the last line of defence if a row gets here some other way.
      problems.push({ row: rowNumber, message: FUTURE_DATE(asOf) });
      continue;
    }
    const draft: StockDraft = {
      sku,
      skuKey: skuKeyOf(sku),
      title: textOf(record, "title"),
      location: textOf(record, "location") ?? "",
      onHand: numberOrNull(record, "on_hand"),
      available: numberOrNull(record, "available"),
      committed: numberOrNull(record, "committed"),
      incoming: numberOrNull(record, "incoming"),
      unavailable: numberOrNull(record, "unavailable"),
      asOf,
      firstRow: rowNumber,
    };
    const key = `${draft.skuKey}|${draft.location.toLowerCase()}|${draft.asOf}`;
    const first = seen.get(key);
    if (first) {
      problems.push({ row: rowNumber, message: `${sku}${draft.location ? ` at ${draft.location}` : ""} is on row ${first.firstRow} as well. The first one was used.` });
      continue;
    }
    seen.set(key, draft);
  }
  return { drafts: [...seen.values()], problems, notTracked };
}

const asDate = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);
const day = (value: Date): string => value.toISOString().slice(0, 10);
const keyOf = (skuKey: string, location: string, asOf: string) => `${skuKey}|${location.toLowerCase()}|${asOf}`;

/** What a draft says, as columns. */
const stockData = (draft: StockDraft) => ({
  sku: draft.sku,
  title: draft.title,
  location: draft.location,
  onHand: draft.onHand,
  available: draft.available,
  committed: draft.committed,
  incoming: draft.incoming,
  unavailable: draft.unavailable,
});

/** Only what the new file knows: a quantity it doesn't carry never blanks one an earlier file gave for the same day. */
const reportedOnly = (data: ReturnType<typeof stockData>) => Object.fromEntries(Object.entries(data).filter(([, value]) => value !== null && value !== undefined));

export function stockLoader(source: "shopify" | "prozo") {
  return async function loadStock(ctx: NormalizeContext, rows: NormalizeRow[]): Promise<NormalizeResult> {
    const { tx, businessId, importId, strategy, timeZone } = ctx;
    // The day the import started, the same for every chunk of it (a file with no date column is dated that day).
    const { drafts, problems, notTracked } = buildStockDrafts(rows, todayInTimezone(timeZone, ctx.startedAt));
    const result: NormalizeResult = { created: 0, updated: 0, skipped: notTracked + problems.length, problems };
    if (drafts.length === 0) return result;
    const ledger = new Ledger(tx, importId);

    const existing = new Map<string, Prisma.StockLevelGetPayload<Record<string, never>>>();
    for (const part of chunk(drafts, 2000)) {
      const found = await tx.stockLevel.findMany({
        where: { businessId, source, skuKey: { in: [...new Set(part.map((draft) => draft.skuKey))] }, asOfDate: { in: [...new Set(part.map((draft) => asDate(draft.asOf)))] } },
      });
      for (const row of found) existing.set(keyOf(row.skuKey, row.location, day(row.asOfDate)), row);
    }

    const fresh = drafts.filter((draft) => !existing.has(keyOf(draft.skuKey, draft.location, draft.asOf)));
    for (const part of chunk(fresh, 2000)) {
      const created = await tx.stockLevel.createManyAndReturn({
        data: part.map((draft) => ({ businessId, source, skuKey: draft.skuKey, asOfDate: asDate(draft.asOf), createdByImportId: importId, ...stockData(draft) })),
        select: { id: true },
      });
      await ledger.created("stockLevel", created.map((row) => row.id));
      result.created += created.length;
    }

    const changing = drafts.filter((draft) => existing.has(keyOf(draft.skuKey, draft.location, draft.asOf)));
    if (strategy === "skip_existing") {
      result.skipped += changing.length;
      return result;
    }
    if (changing.length > 0) {
      await ledger.updated("stockLevel", changing.map((draft) => ({ id: existing.get(keyOf(draft.skuKey, draft.location, draft.asOf))!.id, before: snapshot(existing.get(keyOf(draft.skuKey, draft.location, draft.asOf))) })));
      for (const draft of changing) {
        const row = existing.get(keyOf(draft.skuKey, draft.location, draft.asOf))!;
        await tx.stockLevel.update({ where: { id: row.id }, data: { ...reportedOnly(stockData(draft)), updatedByImportId: importId } });
      }
      result.updated += changing.length;
    }
    return result;
  };
}

// ── Undoing ────────────────────────────────────────────────────────────────────────────────────

/** Puts back what the import changed, and removes the rows it created. */
export async function rollbackStock({ tx, importId }: { tx: Prisma.TransactionClient; businessId: string; importId: string }): Promise<void> {
  const effects = await effectsOf(tx, importId, "stockLevel");
  for (const effect of effects.filter((entry) => entry.action === "updated")) {
    const before = effect.before as Record<string, unknown> | null;
    if (!before) continue;
    const { id: _id, ...scalars } = before;
    void _id;
    await tx.stockLevel.updateMany({ where: { id: effect.entityId }, data: scalars as Prisma.StockLevelUncheckedUpdateManyInput });
  }
  for (const ids of chunk(effects.filter((entry) => entry.action === "created").map((entry) => entry.entityId))) {
    await tx.stockLevel.deleteMany({ where: { id: { in: ids } } });
  }
  await clearEffects(tx, importId);
}

export const SHOPIFY_INVENTORY: ImportDefinition = {
  source: "shopify",
  reportType: "inventory",
  label: "Inventory",
  fields: SHOPIFY_INVENTORY_FIELDS,
  // One row per variant and place; a repeat of both in one file is a duplicate.
  rowKey: ["sku", "location"],
  checkRecord: checkStockRow,
  normalize: stockLoader("shopify"),
  rollback: rollbackStock,
};

export const PROZO_STOCK: ImportDefinition = {
  source: "prozo",
  reportType: "stock",
  label: "Stock",
  fields: PROZO_STOCK_FIELDS,
  dateField: "as_of",
  rowKey: ["sku", "location", "as_of"],
  checkRecord: checkStockRow,
  normalize: stockLoader("prozo"),
  rollback: rollbackStock,
};
