// What an export is made of: one or more sheets of rows, plus a few notes saying what the numbers are. The same
// description produces the CSV and the Excel workbook, so the two always agree.

export type ColumnKind = "text" | "integer" | "money" | "percent" | "ratio" | "date" | "datetime";

export type Cell = string | number | Date | null;

export type ExportColumn = {
  key: string;
  label: string;
  kind: ColumnKind;
  /**
   * In the workbook, a formula over the other columns of the same row, written with {key} placeholders:
   * `={gross}-{discounts}`. The CSV carries the row's value instead. The workbook recalculates if someone edits the inputs.
   */
  formula?: string;
  /** On the totals row: add the column up ("sum"), or recompute it from the totals with `formula` ("formula"). Blank otherwise. */
  total?: "sum" | "formula";
  /** Width in characters. */
  width?: number;
};

export type ExportSheet = {
  /** The tab's name (Excel allows 31 characters). */
  name: string;
  columns: ExportColumn[];
  rows: Record<string, Cell>[];
  /** Add a totals row. In the workbook it is live formulas. */
  totals?: boolean;
};

export type ExportDocument = {
  /** The file name without extension or date. */
  baseName: string;
  timeZone: string;
  sheets: ExportSheet[];
  /** Label and value pairs for the "About this export" sheet. */
  notes: [label: string, value: string][];
  /** What the last sheet is called: "About this export" unless a report says otherwise. */
  aboutName?: string;
};
