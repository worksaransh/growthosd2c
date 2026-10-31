import { parseDateTimeCell } from "./date-time";
import { uniqueHeaders } from "./headers";
import { inferColumns } from "./infer";
import { detectHeaderRow, iterateRows, listSheets, type RowRecord, type SourceFile } from "./readers";
import type { ColumnProfile, Preview } from "./types";
import { isBlank } from "./values";

/** The header is searched for within this many rows from the top. */
export const HEADER_SCAN_ROWS = 50;
const INFER_ROWS = 2000;
const PREVIEW_ROWS = 50;
const DATE_HEADER_HINT = /(date|created|time|day|paid|placed|ordered)/i;

export type PreviewOptions = {
  /** 1-based physical row of the header. Detected when omitted. */
  headerRow?: number;
  timeZone: string;
};

/** Pads or trims a row to exactly `width` cells. */
export function alignRow(cells: string[], width: number): string[] {
  if (cells.length === width) return cells;
  if (cells.length > width) return cells.slice(0, width);
  return [...cells, ...Array<string>(width - cells.length).fill("")];
}

export const isBlankRow = (cells: string[]): boolean => cells.every(isBlank);

function makeDateTracker(columns: ColumnProfile[], timeZone: string) {
  const candidates = columns.filter((c) => c.type === "date" || c.type === "datetime");
  const column = candidates.find((c) => DATE_HEADER_HINT.test(c.header)) ?? candidates[0];
  if (!column) return null;

  let from: string | null = null;
  let to: string | null = null;
  return {
    add(row: string[]) {
      const parsed = parseDateTimeCell(row[column.index] ?? "", column.dateOrder ?? "DMY", timeZone);
      if (!parsed) return;
      if (from === null || parsed.date < from) from = parsed.date;
      if (to === null || parsed.date > to) to = parsed.date;
    },
    result: () => (from && to ? { column: column.header, from, to } : undefined),
  };
}

/** Reads a file once and describes it: header, column types, sample rows, row count, covered period. */
export async function buildPreview(file: SourceFile, options: PreviewOptions): Promise<Preview> {
  const sheetNames = file.ext === "xlsx" ? await listSheets(file.path) : undefined;
  const sheetName = file.ext === "xlsx" ? (file.sheetName ?? sheetNames?.[0]) : undefined;

  const iterator = iterateRows({ ...file, sheetName });
  try {
    // The header isn't necessarily row 1, so look at the top of the file first.
    const head: RowRecord[] = [];
    let exhausted = false;
    while (head.length < HEADER_SCAN_ROWS) {
      const next = await iterator.next();
      if (next.done) {
        exhausted = true;
        break;
      }
      head.push(next.value);
    }
    if (head.length === 0 || head.every((row) => isBlankRow(row.cells))) throw new Error("The file has no data in it.");

    const headerIndex = options.headerRow
      ? head.findIndex((row) => row.rowNumber === options.headerRow)
      : detectHeaderRow(head.map((row) => row.cells));
    if (headerIndex < 0) throw new Error(`Row ${options.headerRow} isn't in the first ${HEADER_SCAN_ROWS} rows of the file.`);

    const headerRecord = head[headerIndex];
    const lastUsed = headerRecord.cells.findLastIndex((cell) => cell.trim() !== "");
    if (lastUsed < 0) throw new Error(`Row ${headerRecord.rowNumber} is empty, so it can't be the header.`);
    const headers = uniqueHeaders(headerRecord.cells.slice(0, lastUsed + 1));
    const width = headers.length;

    const shown: string[][] = [];
    const sample: string[][] = [];
    let rowCount = 0;
    const inferred: { columns: ColumnProfile[] | null; tracker: ReturnType<typeof makeDateTracker> } = {
      columns: null,
      tracker: null,
    };

    const finishSample = () => {
      inferred.columns = inferColumns(headers, sample);
      inferred.tracker = makeDateTracker(inferred.columns, options.timeZone);
      for (const row of sample) inferred.tracker?.add(row);
    };

    const consume = (cells: string[]) => {
      const row = alignRow(cells, width);
      if (isBlankRow(row)) return;
      rowCount += 1;
      if (shown.length < PREVIEW_ROWS) shown.push(row);
      if (inferred.columns === null) {
        sample.push(row);
        if (sample.length >= INFER_ROWS) finishSample();
      } else {
        inferred.tracker?.add(row);
      }
    };

    for (const row of head.slice(headerIndex + 1)) consume(row.cells);
    while (!exhausted) {
      const next = await iterator.next();
      if (next.done) break;
      consume(next.value.cells);
    }
    if (inferred.columns === null) finishSample();

    return {
      sheetNames,
      sheetName,
      headerRow: headerRecord.rowNumber,
      columns: inferred.columns ?? [],
      rows: shown,
      rowCount,
      dateGuess: inferred.tracker?.result(),
    };
  } finally {
    await iterator.return?.(undefined);
  }
}
