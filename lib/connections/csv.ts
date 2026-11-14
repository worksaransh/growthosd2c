// A platform's answer, written as the file its own export would be, so it can go through the same checks and the same importer as a file a person uploads.

const cell = (value: string | number | null | undefined): string => {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** One header row, then the rows, each a list of cells in the header's order. A leading zero or a long number stays text because every cell is written as it is. */
export function toCsv(headers: readonly string[], rows: readonly (readonly (string | number | null | undefined)[])[]): string {
  return [headers, ...rows].map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";
}

/** "gid://shopify/Order/450789469" -> "450789469". */
export const numericId = (gid: string): string => gid.slice(gid.lastIndexOf("/") + 1);

/** A moment as Shopify's own export writes it ("2026-11-06 05:38:10 +0000"): the same instant, in UTC, which the importer reads with its zone. */
export function exportMoment(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.toISOString().slice(0, 19).replace("T", " ")} +0000`;
}
