// Builds a report: the exports that belong to it, for the dates chosen, as the sheets of one workbook, with a first-class account of what is
// missing. Every sheet is the export of the same name (so it is what the screen shows, with the same live formulas); a sheet the person's
// role can't see is left out and said to be; a sheet too long for a workbook is left out and says where its CSV is.
import { formatDate, formatRange, type DateRange } from "@/lib/date-range";
import { EXPORTS, XLSX_ROW_LIMIT, type ExportId } from "@/lib/export/catalog";
import { localText } from "@/lib/export/csv";
import { buildExport, type ExportContext } from "@/lib/export/datasets";
import { inventoryFor } from "@/lib/export/inventory-source";
import type { ExportDocument, ExportSheet } from "@/lib/export/types";
import { missingSpans, rangeCoverage, type ImportCoverage } from "@/lib/metrics/coverage";
import { COVERAGE_LABEL, partsFor, sourcesOf, type CoverageKind, type ReportDef } from "./catalog";

// ── How far each kind of file reaches ──────────────────────────────────────────────────────────

export type CoverageState = "complete" | "partial" | "none" | "never";
export type CoverageNote = { kind: CoverageKind; label: string; state: CoverageState; text: string; /** What the screen calls the state, when "whole period" or "partial" would be the wrong words (a stock count has no period). */ badge?: string };

// A stock count and a sales pace have no period to cover: they are described by `stockNote` and `paceNote`, never judged against the dates chosen.
type PeriodKind = Exclude<CoverageKind, "stock" | "pace">;
const coverageOf = (ctx: ExportContext, kind: PeriodKind): ImportCoverage => ({ orders: ctx.coverage, ads: ctx.adCoverage, shipments: ctx.shipmentCoverage, payments: ctx.paymentCoverage })[kind];

const span = (range: DateRange) => formatRange(range);

/** For the dates chosen: whether each kind of file covers all of them, some, or none, in words. (A stock count and a sales pace have no period: see `coverageFor`.) */
export function coverageNotes(ctx: ExportContext, kinds: readonly CoverageKind[]): CoverageNote[] {
  return kinds.filter((kind): kind is PeriodKind => kind !== "stock" && kind !== "pace").map((kind): CoverageNote => {
    const label = COVERAGE_LABEL[kind];
    const coverage = coverageOf(ctx, kind);
    if (!coverage) return { kind, label, state: "never", text: "Nothing has been imported yet." };
    const state = rangeCoverage(ctx.range, coverage);
    const reach = `Imported for ${span({ from: coverage.from, to: coverage.to })}`;
    if (state === "complete") return { kind, label, state, text: `${reach}, which covers every day chosen.` };
    if (state === "none") return { kind, label, state, text: `${reach}. Nothing is imported for the days chosen, so there are no figures.` };
    const missing = missingSpans(ctx.range, coverage).map(span).join(", ");
    return { kind, label, state, text: `${reach}. Nothing is imported for ${missing}, so the figures are partial.` };
  });
}

/** The latest stock count: when it was taken and by whom, and that it is old when it is a week or more. */
export async function stockNote(ctx: ExportContext): Promise<CoverageNote> {
  const label = COVERAGE_LABEL.stock;
  const data = await inventoryFor(ctx);
  if (!data.stock) return { kind: "stock", label, state: "never", text: "Nothing has been imported yet." };
  const old = data.stock.age >= 7;
  const text = `Counted on ${formatDate(data.stock.asOf)} (${data.stock.source === "prozo" ? "Prozo" : "Shopify"}), ${data.stock.age} day${data.stock.age === 1 ? "" : "s"} before this was made.${old ? " A count a week or more old may no longer match the shelves." : ""}`;
  return { kind: "stock", label, state: old ? "partial" : "complete", text, badge: old ? "Old count" : "Latest count" };
}

/**
 * How fast SKUs sell is measured over the latest 30 days the orders cover, whatever dates the report was asked for. So the note says which days
 * those are, or why the pace can't be used, rather than judging the orders against the dates chosen (which the inventory sheets ignore).
 */
export async function paceNote(ctx: ExportContext): Promise<CoverageNote> {
  const label = COVERAGE_LABEL.pace;
  const data = await inventoryFor(ctx);
  if (!data.paceWindow) return { kind: "pace", label, state: "never", text: data.paceReason ?? "No orders have been imported yet.", badge: "No orders yet" };
  if (!data.paceKnown) return { kind: "pace", label, state: "partial", text: data.paceReason ?? "Orders for some of the latest 30 days aren't imported.", badge: "Not known" };
  return { kind: "pace", label, state: "complete", text: `Measured over ${formatRange(data.paceWindow)}, the latest 30 days the orders cover, whatever dates were chosen.`, badge: "Latest 30 days" };
}

/** How far each kind of file reaches for the dates chosen, the stock count's age, and the days sales were measured over. */
export async function coverageFor(ctx: ExportContext, kinds: readonly CoverageKind[]): Promise<CoverageNote[]> {
  const notes = coverageNotes(ctx, kinds);
  if (kinds.includes("stock")) notes.push(await stockNote(ctx));
  if (kinds.includes("pace")) notes.push(await paceNote(ctx));
  return notes;
}

// ── The report ─────────────────────────────────────────────────────────────────────────────────

export type LeftOut = { part: ExportId; why: string };
export type BuiltReport = { document: ExportDocument; sheets: { part: ExportId; sheet: string }[]; leftOut: LeftOut[]; coverage: CoverageNote[] };

/** A sheet name Excel accepts (31 characters, no repeats): a repeat gets a number. */
export function uniqueSheetName(wanted: string, used: Set<string>): string {
  const base = wanted.replace(/[\\/?*[\]:]/g, " ").replace(/\s+/g, " ").trim().slice(0, 31) || "Sheet";
  let name = base;
  for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base.slice(0, 31 - ` (${n})`.length)} (${n})`;
  used.add(name.toLowerCase());
  return name;
}

/** What every export says about itself that a report says once instead of on every sheet. */
const SHARED_LABELS = new Set(["Export", "Business", "Period", "Time zone", "Generated", "Generated by", "Percentages", "Sample data", "As of", "Who sees what", "What it holds"]);

/** The row limit and the way an export is built can be replaced, for the tests. */
export type BuildOptions = { rowLimit?: number; build?: (part: ExportId, ctx: ExportContext) => Promise<ExportDocument> };

export async function buildReport(report: ReportDef, ctx: ExportContext, options: BuildOptions = {}): Promise<BuiltReport> {
  const { rowLimit = XLSX_ROW_LIMIT, build = buildExport } = options;
  const { included, leftOut: noAccess } = partsFor(report, ctx.granted);
  const documents = await Promise.all(included.map(async (part) => [part, await build(part, ctx)] as const));

  const used = new Set<string>();
  const sheets: ExportSheet[] = [];
  const named: BuiltReport["sheets"] = [];
  const leftOut: LeftOut[] = noAccess.map((part) => ({ part, why: "your role can't see it" }));
  const definitions: [string, string][] = [];
  const kept: ExportId[] = [];

  for (const [part, document] of documents) {
    const tooLong = document.sheets.find((sheet) => sheet.rows.length > rowLimit);
    if (tooLong) {
      leftOut.push({ part, why: `it has ${tooLong.rows.length.toLocaleString("en-IN")} rows, too many for a workbook (download its CSV from its screen)` });
      continue;
    }
    kept.push(part);
    // A sheet is named for its export ("Meta campaigns", not the "Campaigns" both Meta's and Google's call theirs); an export's extra sheets keep their own names.
    let first: string = EXPORTS[part].title;
    document.sheets.forEach((sheet, index) => {
      const name = uniqueSheetName(index === 0 ? EXPORTS[part].title : sheet.name, used);
      if (index === 0) first = name;
      sheets.push({ ...sheet, name });
      named.push({ part, sheet: name });
    });
    // Each export's own definitions and cautions, said once and labelled with the sheet they belong to.
    for (const [label, value] of document.notes) {
      if (!SHARED_LABELS.has(label) && !/ imported$/.test(label)) definitions.push([`${first}: ${label}`, value]);
    }
  }

  const coverage = await coverageFor(ctx, sourcesOf(kept));
  const notes: ExportDocument["notes"] = [
    ["Report", report.title],
    ["Business", ctx.businessName],
    ["Period", formatRange(ctx.range)],
    ["Time zone", ctx.timeZone],
    ["Generated", localText(ctx.generatedAt, ctx.timeZone, true)],
    ["Generated by", ctx.requestedBy],
    ["Sheets", named.length > 0 ? named.map((entry) => entry.sheet).join("; ") : "None: nothing in this report is available."],
  ];
  if (leftOut.length > 0) notes.push(["Left out", leftOut.map((entry) => `${EXPORTS[entry.part].title} (${entry.why})`).join("; ")]);
  for (const note of coverage) notes.push([note.kind === "pace" ? `${note.label} measured` : `${note.label} imported`, note.text]);
  if (ctx.sampleImports > 0) notes.push(["Sample data", `${ctx.sampleImports} of the imports behind this are sample data (files named SAMPLE-…), not real figures. Roll them back in Import History.`]);
  notes.push(["Percentages", "In the workbook, percentages are real percentages. Totals and derived columns are live formulas, so editing a figure recalculates them."]);
  notes.push(...definitions);

  return { document: { baseName: report.id, timeZone: ctx.timeZone, sheets, notes, aboutName: "About this report" }, sheets: named, leftOut, coverage };
}
