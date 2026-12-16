// Reshaping a generated export the way real ones differ from it: a column missing, a cell left blank on an order's later
// rows, an order's rows far apart. Used by the database tests to check the importers don't depend on the tidy shape.
import { parse } from "csv-parse/sync";
import { toCsv } from "@/lib/samples/csv";

const read = (csv: string): string[][] => parse(csv.replace(/^﻿/, ""), { relax_column_count: true, skip_empty_lines: true }) as string[][];
const write = (rows: string[][]): string => toCsv(rows[0], rows.slice(1));

function indexOf(header: string[], name: string): number {
  const index = header.indexOf(name);
  if (index < 0) throw new Error(`No column called ${name}`);
  return index;
}

/** The same export without one column, as one that didn't include it would be. */
export function dropColumn(csv: string, name: string): string {
  const rows = read(csv);
  const index = indexOf(rows[0], name);
  return write(rows.map((row) => row.filter((_, i) => i !== index)));
}

/** The same export with `name` blank on every row that repeats the previous row's `groupBy` (the later lines of an order). */
export function blankOnLaterRows(csv: string, name: string, groupBy: string): string {
  const rows = read(csv);
  const cell = indexOf(rows[0], name);
  const group = indexOf(rows[0], groupBy);
  let last: string | null = null;
  for (const row of rows.slice(1)) {
    if (row[group] === last) row[cell] = "";
    else last = row[group];
  }
  return write(rows);
}

/** The same export with all but the first row of one group moved to the very end, so that group's rows are far apart. */
export function moveLaterRowsToEnd(csv: string, groupBy: string, value: string): string {
  const rows = read(csv);
  const group = indexOf(rows[0], groupBy);
  const body = rows.slice(1);
  const mine = body.filter((row) => row[group] === value);
  if (mine.length < 2) throw new Error(`${value} has fewer than two rows`);
  const moved = new Set(mine.slice(1));
  return write([rows[0], ...body.filter((row) => !moved.has(row)), ...mine.slice(1)]);
}
