// Which columns of a table a person has switched off, kept in this browser. Pure, so the rules are tested without a browser.
const SAFE_KEY = /^[A-Za-z0-9_-]+$/;

export const storageKey = (path: string, tableId: string): string => `d2c.cols.${path}.${tableId}`;

/** The hidden keys read back from storage, keeping only columns that still exist (a table may change between visits). */
export function parseHidden(raw: string | null, validKeys: readonly string[]): string[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.filter((k): k is string => typeof k === "string" && validKeys.includes(k));
  } catch {
    return [];
  }
}

/** Switches one column; at least one always stays visible, so the table can't be emptied. */
export function toggleColumn(hidden: readonly string[], key: string, allKeys: readonly string[]): string[] {
  if (hidden.includes(key)) return hidden.filter((k) => k !== key);
  const next = [...hidden, key];
  return allKeys.every((k) => next.includes(k)) ? [...hidden] : next;
}

/** CSS that hides the given columns inside one table (matched by data-dt and data-col). Keys that aren't plain words are skipped. */
export function hideCss(tableId: string, hidden: readonly string[]): string {
  if (!SAFE_KEY.test(tableId)) return "";
  return hidden
    .filter((key) => SAFE_KEY.test(key))
    .map((key) => `[data-dt="${tableId}"] [data-col="${key}"]{display:none}`)
    .join("");
}
