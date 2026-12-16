// An export as an Excel workbook. Derived columns are live formulas (net revenue = gross − discounts − …, average
// order value = net revenue ÷ orders), and the totals row is SUM formulas plus the same derived formulas applied to the
// totals, so editing a number in the workbook updates everything that depends on it. A last sheet says what the numbers
// are and how they were worked out.
import writeExcelFile from "write-excel-file/node";
import { columnLetter, formulaFor, layoutOf, sumFormula } from "./formula";
import type { Cell, ColumnKind, ExportColumn, ExportDocument, ExportSheet } from "./types";

type SheetCell = { value: string | number | boolean | Date | null; type?: unknown; format?: string; fontWeight?: "bold"; backgroundColor?: string; align?: "left" | "right" | "center"; wrap?: boolean };

const FORMAT: Record<ColumnKind, string | undefined> = {
  text: undefined,
  integer: "#,##0",
  money: "#,##0.00",
  percent: "0.00%",
  ratio: "0.00",
  date: "yyyy-mm-dd",
  datetime: "yyyy-mm-dd hh:mm",
};

const HEADER: Pick<SheetCell, "fontWeight" | "backgroundColor"> = { fontWeight: "bold", backgroundColor: "#E8E8E4" };

/** Excel dates carry no timezone, so a moment becomes the wall-clock time in the business's timezone, written as if it were UTC. */
function wallClock(date: Date, timeZone: string): Date {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23" }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value);
  return new Date(Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second")));
}

function dataCell(value: Cell, column: ExportColumn, timeZone: string): SheetCell {
  const format = FORMAT[column.kind];
  if (value === null || value === undefined) return { value: null };
  if (value instanceof Date) {
    const local = wallClock(value, timeZone);
    // A date column holds whole days, so the time of day is dropped.
    const day = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()));
    return { value: column.kind === "date" ? day : local, type: Date, format };
  }
  if (typeof value === "number") return { value, type: Number, format, align: "right" };
  return { value, type: String };
}

function formulaCell(formula: string, column: ExportColumn, bold = false): SheetCell {
  // The file format wants the formula without its leading "=": that is only how Excel shows it.
  return { value: formula.replace(/^=/, ""), type: "Formula", format: FORMAT[column.kind], align: "right", ...(bold ? { fontWeight: "bold" as const } : {}) };
}

export function sheetData(sheet: ExportSheet, timeZone: string): SheetCell[][] {
  const data: SheetCell[][] = [sheet.columns.map((column) => ({ value: column.label, ...HEADER }))];
  const { firstRow, totalsRow } = layoutOf(sheet);

  sheet.rows.forEach((row, index) => {
    data.push(
      sheet.columns.map((column) =>
        column.formula ? formulaCell(formulaFor(sheet, column, firstRow + index), column) : dataCell(row[column.key] ?? null, column, timeZone),
      ),
    );
  });

  if (sheet.totals) {
    data.push(
      sheet.columns.map((column, index): SheetCell => {
        if (column.total === "sum") return formulaCell(sumFormula(sheet, column), column, true);
        if (column.total === "formula" && column.formula) return formulaCell(formulaFor(sheet, column, totalsRow), column, true);
        return index === 0 ? { value: "Total", fontWeight: "bold" } : { value: null };
      }),
    );
  }
  return data;
}

function widthOf(column: ExportColumn): number {
  if (column.width) return column.width;
  switch (column.kind) {
    case "datetime": return 18;
    case "date": return 12;
    case "money": return 14;
    case "text": return Math.max(14, Math.min(40, column.label.length + 4));
    default: return Math.max(10, column.label.length + 2);
  }
}

export async function documentToXlsx(doc: ExportDocument): Promise<Buffer> {
  const sheets = doc.sheets.map((sheet) => ({
    sheet: sheet.name.slice(0, 31),
    data: sheetData(sheet, doc.timeZone),
    columns: sheet.columns.map((column) => ({ width: widthOf(column) })),
    stickyRowsCount: 1,
  }));
  sheets.push({
    sheet: doc.aboutName ?? "About this export",
    data: [
      [
        { value: doc.aboutName ?? "About this export", ...HEADER },
        { value: "", ...HEADER },
      ],
      ...doc.notes.map(([label, value]): SheetCell[] => [{ value: label, fontWeight: "bold" }, { value, type: String, wrap: true }]),
    ],
    columns: [{ width: 26 }, { width: 110 }],
    stickyRowsCount: 1,
  });
  // The library's own types for cells are narrower than ours (it derives the type from the value), so this is where the two meet.
  return (await writeExcelFile(sheets as never).toBuffer()) as Buffer;
}

export { columnLetter };
