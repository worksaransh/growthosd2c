import { createHash } from "node:crypto";

/** Lowercase words only: "Amount spent (INR)" -> "amount spent inr". */
export function normalizeHeader(header: string): string {
  return header
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Makes every header non-empty and distinct, so columns can be addressed by name. */
export function uniqueHeaders(cells: string[]): string[] {
  const seen = new Map<string, number>();
  return cells.map((cell, index) => {
    const base = cell.trim() === "" ? `Column ${index + 1}` : cell.trim();
    const key = base.toLowerCase();
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    return count === 1 ? base : `${base} (${count})`;
  });
}

/**
 * Identifies the *shape* of a file by its column names, ignoring order and punctuation, so a
 * re-export of the same report finds the mapping saved for it.
 */
export function headerFingerprint(headers: string[]): string {
  const normalized = headers
    .map(normalizeHeader)
    .filter((header) => header !== "")
    .sort();
  return createHash("sha1").update(normalized.join("|")).digest("hex").slice(0, 20);
}
