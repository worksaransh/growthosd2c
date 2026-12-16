import { createReadStream } from "node:fs";
import { open } from "node:fs/promises";
import { Readable } from "node:stream";
import { parse } from "csv-parse";
import { readSheet } from "read-excel-file/node";
import { parseNumber } from "./values";

export type SourceFile = { path: string; ext: "csv" | "xlsx"; sheetName?: string };

/** One row as it sits in the file. `rowNumber` is 1-based and matches what Excel shows. */
export type RowRecord = { rowNumber: number; cells: string[] };

const SNIFF_BYTES = 64 * 1024;
const DELIMITERS = [",", "\t", ";", "|"];

async function readHead(path: string): Promise<Buffer> {
  const handle = await open(path, "r");
  try {
    const buffer = Buffer.alloc(SNIFF_BYTES);
    const { bytesRead } = await handle.read(buffer, 0, SNIFF_BYTES, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

/**
 * UTF-8 unless the bytes say otherwise; Windows-1252 is what older Indian exports tend to be.
 * `truncated` says the block is only the start of a larger file, so it may end mid-character.
 */
export function detectEncoding(head: Buffer, truncated = false): string {
  if (head[0] === 0xff && head[1] === 0xfe) return "utf-16le";
  if (head[0] === 0xfe && head[1] === 0xff) return "utf-16be";
  for (let cut = 0; cut <= (truncated ? 3 : 0); cut++) {
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(head.subarray(0, head.length - cut));
      return "utf-8";
    } catch {
      // try again with fewer bytes
    }
  }
  return "windows-1252";
}

/**
 * Picks the delimiter that splits the most lines the same way. Counting only lines that contain it
 * means a title or date-range line above the header (Google Ads exports) doesn't throw it off.
 */
export function detectDelimiter(text: string): string {
  const lines = text
    .split(/\r\n|\n|\r/)
    .filter((line) => line.trim() !== "")
    .slice(0, 30)
    .map((line) => line.replace(/"[^"]*"/g, ""));

  let best = ",";
  let bestScore = 0;
  for (const candidate of DELIMITERS) {
    const frequency = new Map<number, number>();
    for (const line of lines) {
      const count = line.split(candidate).length - 1;
      if (count > 0) frequency.set(count, (frequency.get(count) ?? 0) + 1);
    }
    const score = Math.max(0, ...frequency.values());
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

async function* decodeChunks(path: string, encoding: string): AsyncGenerator<string> {
  const decoder = new TextDecoder(encoding);
  for await (const chunk of createReadStream(path)) {
    yield decoder.decode(chunk as Buffer, { stream: true });
  }
  const tail = decoder.decode();
  if (tail) yield tail;
}

async function* csvRows(path: string): AsyncGenerator<RowRecord> {
  const head = await readHead(path);
  const encoding = detectEncoding(head, head.length >= SNIFF_BYTES);
  const delimiter = detectDelimiter(new TextDecoder(encoding).decode(head));

  const parser = parse({
    delimiter,
    bom: true,
    relax_column_count: true,
    relax_quotes: true,
    skip_empty_lines: false,
  });
  const source = Readable.from(decodeChunks(path, encoding));
  source.on("error", (error) => parser.destroy(error));
  source.pipe(parser);

  let rowNumber = 0;
  try {
    for await (const record of parser) {
      rowNumber += 1;
      yield { rowNumber, cells: (record as (string | undefined)[]).map((cell) => cell ?? "") };
    }
  } finally {
    source.destroy();
    parser.destroy();
  }
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

// Excel stores no timezone, so the date's UTC fields are the wall-clock values the sheet shows.
function formatWallClock(date: Date): string {
  const day = `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
  const midnight = date.getUTCHours() === 0 && date.getUTCMinutes() === 0 && date.getUTCSeconds() === 0;
  return midnight ? day : `${day} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
}

function cellToString(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return formatWallClock(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value);
}

async function* xlsxRows(path: string, sheetName?: string): AsyncGenerator<RowRecord> {
  const rows = await readSheet(path, sheetName);
  let rowNumber = 0;
  for (const row of rows) {
    rowNumber += 1;
    yield { rowNumber, cells: row.map(cellToString) };
  }
}

export function iterateRows(file: SourceFile): AsyncGenerator<RowRecord> {
  return file.ext === "csv" ? csvRows(file.path) : xlsxRows(file.path, file.sheetName);
}

/** Sheet names of an .xlsx file, via the error the reader raises for a sheet that doesn't exist. */
export async function listSheets(path: string): Promise<string[]> {
  try {
    await readSheet(path, "\u0000no-such-sheet");
  } catch (error) {
    const sheets = (error as { sheets?: unknown }).sheets;
    if ((error as Error).name === "SheetNotFoundError" && Array.isArray(sheets)) return sheets.map(String);
    throw error;
  }
  return [];
}

/**
 * Finds the header row among the first rows. Exports sometimes put a title and a date range above
 * it (Google Ads), so the header is the first row that is nearly as wide as the widest row, all
 * text, and made of distinct names. Returns an index into `rows`.
 */
export function detectHeaderRow(rows: string[][]): number {
  const widths = rows.map((row) => row.filter((cell) => cell.trim() !== "").length);
  const maxWidth = Math.max(0, ...widths);
  const minWidth = Math.min(2, maxWidth);
  const wideEnough = Math.max(minWidth, Math.ceil(maxWidth * 0.6));

  for (let i = 0; i < rows.length; i++) {
    if (widths[i] < wideEnough) continue;
    const cells = rows[i].map((cell) => cell.trim()).filter((cell) => cell !== "");
    const textual = cells.filter((cell) => parseNumber(cell) === null).length / cells.length;
    // Real exports do repeat column names, so only reject rows that are mostly the same value.
    const distinct = new Set(cells.map((cell) => cell.toLowerCase())).size / cells.length;
    if (textual >= 0.8 && distinct >= 0.5) return i;
  }
  return 0;
}
