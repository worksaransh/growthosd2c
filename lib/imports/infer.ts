import { hasTimeOfDay, parseDateTimeCell } from "./date-time";
import { normalizeHeader } from "./headers";
import type { ColumnProfile, DateOrder, InferredType } from "./types";
import { hasCurrencyMarker, isBlank, parseNumber } from "./values";

// A type is claimed when this share of the non-blank values fit it, so a stray bad cell doesn't
// turn a whole column into "text".
const MATCH = 0.9;

// Numbers that are really identifiers (order ids, AWBs, pincodes, phone numbers) must never be
// summed or have their leading zeros stripped. Only the *last* word of the header counts, so
// "Order ID" is an id but "Number of purchases" is not.
const ID_LAST_WORD =
  /\b(id|sku|awb|code|ref|reference|utr|pincode|pin|zip|postal|phone|mobile|contact|gstin|hsn|barcode|tracking|invoice|number|no)$/;

const NUMERIC_STYLE_DATE = /^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}/;

type Inference = Pick<ColumnProfile, "type" | "dateOrder" | "dateAmbiguous">;

function inferDate(values: string[]): Inference | null {
  const n = values.length;
  const dmy = values.filter((v) => parseDateTimeCell(v, "DMY", "UTC") !== null).length;
  const mdy = values.filter((v) => parseDateTimeCell(v, "MDY", "UTC") !== null).length;
  if (Math.max(dmy, mdy) / n < MATCH) return null;

  const type: InferredType = values.filter(hasTimeOfDay).length / n >= 0.5 ? "datetime" : "date";
  const numericStyle = values.filter((v) => NUMERIC_STYLE_DATE.test(v)).length / n >= 0.5;

  // Year-first and named-month dates can only be read one way.
  if (!numericStyle) return { type, dateOrder: "YMD" };

  // Some value with a first part over 12 can only be day-first, and vice versa.
  if (dmy > mdy) return { type, dateOrder: "DMY" };
  if (mdy > dmy) return { type, dateOrder: "MDY" };
  // Every value fits both readings. Assume day-first (India) but say so.
  return { type, dateOrder: "DMY", dateAmbiguous: true };
}

export function inferColumn(header: string, rawValues: string[]): Inference {
  const values = rawValues.map((v) => v.trim()).filter((v) => v !== "");
  const n = values.length;
  if (n === 0) return { type: "empty" };

  const share = (count: number) => count / n;
  const idHint = ID_LAST_WORD.test(normalizeHeader(header));

  // Only words count as booleans: a column of 0s and 1s is more likely a number.
  const boolWords = new Set(["true", "false", "yes", "no"]);
  if (share(values.filter((v) => boolWords.has(v.toLowerCase())).length) >= MATCH) return { type: "boolean" };

  const numbers = values.map(parseNumber);
  if (share(numbers.filter((x) => x !== null).length) >= MATCH) {
    if (idHint) return { type: "id" };
    if (share(values.filter(hasCurrencyMarker).length) >= 0.6) return { type: "currency" };
    const wholeNumbers = values.every((v, i) => numbers[i] === null || (Number.isInteger(numbers[i]) && !v.includes(".")));
    return { type: wholeNumbers ? "integer" : "decimal" };
  }

  if (share(values.filter((v) => v.endsWith("%") && parseNumber(v.slice(0, -1)) !== null).length) >= MATCH) {
    return { type: "percent" };
  }

  const date = inferDate(values);
  if (date) return date;

  return { type: idHint ? "id" : "string" };
}

/** Profiles every column from a sample of rows (cells aligned with `headers`). */
export function inferColumns(headers: string[], rows: string[][]): ColumnProfile[] {
  return headers.map((header, index) => {
    const column = rows.map((row) => row[index] ?? "");
    const samples: string[] = [];
    for (const value of column) {
      const trimmed = value.trim();
      if (trimmed !== "" && !samples.includes(trimmed)) samples.push(trimmed);
      if (samples.length === 5) break;
    }
    return {
      header,
      index,
      blanks: column.filter(isBlank).length,
      samples,
      ...inferColumn(header, column),
    };
  });
}

export type { DateOrder };
