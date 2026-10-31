// Writing CSV for download. The rejected-rows file echoes back text from files other people produced
// (customer names, order notes), so a cell a spreadsheet would run as a formula is defused.

const NEEDS_QUOTES = /[",\r\n]/;
const FORMULA_START = /^[=+\-@\t\r]/;
const PLAIN_NUMBER = /^[+-]?\d[\d,]*(\.\d+)?$/;

/** One CSV cell. Text that starts like a formula gets a leading apostrophe, so Excel and Sheets show it as text. */
export function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? "" : String(value);
  // Plain numbers (-50.00, +919812345678) start with the same characters but can't do anything, so they stay as they are.
  if (FORMULA_START.test(text) && !PLAIN_NUMBER.test(text)) text = `'${text}`;
  return NEEDS_QUOTES.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export const csvLine = (cells: unknown[]): string => cells.map(csvCell).join(",") + "\r\n";
