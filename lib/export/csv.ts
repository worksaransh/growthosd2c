// An export sheet as CSV: a header row of labels, one row per record, and the totals as figures. Percentages are written as
// percentage points (12.34 for 12.34%) with "(%)" in the heading, since a CSV has no cell formats to say so.
import { csvLine } from "@/lib/imports/csv-out";
import { evaluateTemplate } from "./formula";
import type { Cell, ColumnKind, ExportColumn, ExportDocument, ExportSheet } from "./types";

/** A date or time as wall-clock text in the business's timezone. */
export function localText(date: Date, timeZone: string, withTime: boolean): string {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  const day = `${get("year")}-${get("month")}-${get("day")}`;
  return withTime ? `${day} ${get("hour")}:${get("minute")}:${get("second")}` : day;
}

export function formatCell(value: Cell, kind: ColumnKind, timeZone: string): string | number {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return localText(value, timeZone, kind === "datetime");
  if (typeof value === "number") {
    switch (kind) {
      case "money": return value.toFixed(2);
      case "percent": return (value * 100).toFixed(2);
      case "ratio": return value.toFixed(2);
      default: return value;
    }
  }
  return value;
}

export const headingOf = (column: ExportColumn): string => (column.kind === "percent" ? `${column.label} (%)` : column.label);

/** The totals of a sheet as plain values: sums, and derived columns worked out from those sums by their own formulas. */
export function totalsOf(sheet: ExportSheet): Record<string, Cell> {
  const totals: Record<string, Cell> = {};
  for (const column of sheet.columns) {
    if (column.total === "sum") totals[column.key] = sheet.rows.reduce((sum, row) => sum + (typeof row[column.key] === "number" ? (row[column.key] as number) : 0), 0);
  }
  const numbers = Object.fromEntries(Object.entries(totals).map(([key, value]) => [key, typeof value === "number" ? value : 0]));
  for (const column of sheet.columns) {
    if (column.total !== "formula" || !column.formula) continue;
    const value = evaluateTemplate(column.formula, numbers);
    totals[column.key] = typeof value === "number" || typeof value === "string" ? value : null;
    numbers[column.key] = typeof value === "number" ? value : 0;
  }
  return totals;
}

/**
 * The sheet as CSV. The notes (what this is, which period, how complete the data is, whether any of it is sample data) go
 * below the table after a blank line, so they travel with the numbers: a CSV has no second sheet to hold them, and a
 * download of made-up figures must not look like the real thing.
 */
export function sheetToCsv(sheet: ExportSheet, timeZone: string, notes: ExportDocument["notes"] = []): string {
  const lines = [csvLine(sheet.columns.map(headingOf))];
  for (const row of sheet.rows) lines.push(csvLine(sheet.columns.map((column) => formatCell(row[column.key] ?? null, column.kind, timeZone))));
  if (sheet.totals) {
    const totals = totalsOf(sheet);
    lines.push(csvLine(sheet.columns.map((column, index) => (index === 0 && !(column.key in totals) ? "Total" : formatCell(totals[column.key] ?? null, column.kind, timeZone)))));
  }
  if (notes.length > 0) {
    lines.push(csvLine([]), csvLine(["About this export"]));
    for (const [label, value] of notes) lines.push(csvLine([label, value]));
  }
  // The byte-order mark makes Excel open the file as UTF-8 (so ₹ and Indian names survive).
  return "﻿" + lines.join("");
}
