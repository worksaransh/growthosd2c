import type { Prisma } from "@/generated/prisma/client";
import type { CourierSource } from "@/lib/couriers";
import type { SourceKey } from "@/lib/nav";

export type ImportSource = SourceKey | CourierSource | "custom";

/** The types a target field can have. */
export type FieldType =
  | "string"
  | "id"
  | "integer"
  | "decimal"
  | "currency"
  | "percent"
  | "boolean"
  | "date"
  | "datetime";

/** What column inference can conclude about a column of raw text. */
export type InferredType = FieldType | "empty";

/** Day/month/year order of numeric dates such as 01/09/2026. */
export type DateOrder = "DMY" | "MDY" | "YMD";

export type FieldDef = {
  key: string;
  label: string;
  type: FieldType;
  required?: boolean;
  /** Column names this field commonly arrives as. Compared after normalization. */
  aliases: string[];
  /** Flag negative values as a warning (quantities, prices). */
  nonNegative?: boolean;
  /**
   * Money that can only be rupees: this app has no exchange rates, so a value that names another currency ("USD 50", "$50"), or a column whose
   * header does ("Amount spent (USD)"), is rejected instead of being read as rupees and added to them.
   */
  rupeesOnly?: boolean;
  /**
   * Words that, found in a column's header, mean the column is NOT this field: "Pickup State" is where a parcel was picked up, not where it is going, and
   * "Total Attempts" counts the successful attempt too. Checked as whole words. Such a header is never suggested, is dropped from a saved mapping, and is
   * ignored if it is mapped by hand and then loaded.
   */
  notHeaders?: string[];
};

export type ColumnProfile = {
  /** Unique display name (duplicates and blanks in the file are made distinct). */
  header: string;
  /** 0-based position in the file. */
  index: number;
  type: InferredType;
  /** Blank cells in the sampled rows. */
  blanks: number;
  /** Up to five distinct example values. */
  samples: string[];
  dateOrder?: DateOrder;
  /** True when a numeric date could equally be day-first or month-first. */
  dateAmbiguous?: boolean;
};

export type Preview = {
  sheetNames?: string[];
  sheetName?: string;
  /** 1-based physical row number of the header row. */
  headerRow: number;
  columns: ColumnProfile[];
  /** The first rows after the header, aligned with `columns`. */
  rows: string[][];
  /** Non-blank data rows in the file. */
  rowCount: number;
  /** Range of the most date-like column, so the upload step can show what period the file covers. */
  dateGuess?: { column: string; from: string; to: string };
};

/** How a re-import treats records that already exist. */
export type ImportStrategy = "update_existing" | "skip_existing";

export type ImportOptions = {
  /** 1-based physical row number of the header row. */
  headerRow: number;
  sheetName?: string;
  /** Day/month order to use for each date field, by field key. */
  dateOrders: Record<string, DateOrder>;
  strategy: ImportStrategy;
};

/** Field key -> the source column mapped to it (null when unmapped). */
export type ColumnMap = Record<string, string | null>;

/** A date as written, plus the exact instant when it carried a time. */
export type ParsedDate = {
  /** Calendar day (YYYY-MM-DD) in the business timezone. */
  date: string;
  instant?: Date;
};

export type MappedValue = string | number | boolean | ParsedDate | null;
export type MappedRecord = Record<string, MappedValue>;

export type NormalizeContext = {
  tx: Prisma.TransactionClient;
  businessId: string;
  importId: string;
  timeZone: string;
  strategy: ImportStrategy;
  /**
   * When this import started loading: the same moment for every chunk of it. An importer that needs "today" (a stock file with no date
   * column is dated the day it was imported) reads it from here, so a file loaded across midnight is not split over two days.
   */
  startedAt?: Date;
};

/** A row an importer couldn't load, and why: shown after the import so nothing disappears silently. */
export type LoadProblem = { row: number; message: string };

export type NormalizeResult = {
  created: number;
  updated: number;
  skipped: number;
  /** Rows (counted in `skipped`) that couldn't be loaded, with the reason. */
  problems?: LoadProblem[];
};

export type NormalizeRow = { rowNumber: number; record: MappedRecord };

/**
 * Everything the import engine needs to know about one kind of file. The engine is generic; each
 * source's importer is one of these. Without `normalize`, an import stops at the raw layer.
 */
export type ImportDefinition = {
  source: ImportSource;
  reportType: string;
  label: string;
  fields: FieldDef[];
  /** Field holding each record's date: drives the date range and overlap checks. */
  dateField?: string;
  /** Fields that identify a row for in-file duplicate detection. Default: the whole row. */
  rowKey?: string[];
  /** Rows sharing these values are normalized together (e.g. an order's line items). */
  groupKey?: string[];
  /**
   * With `groupKey`: two identical rows inside one group's block are two separate lines (an order that has the same item on two lines), not a
   * duplicate. The same block coming back later in the file is still a duplicate. Without it, identical rows are always duplicates.
   */
  repeatsAreLines?: boolean;
  /**
   * Checks a record once its fields have been read, for rules that span fields (a row covering a whole date range
   * instead of one day, an amount in another currency). Whatever it returns is reported against the row. It may also
   * fill in a field that can be worked out from the others.
   */
  checkRecord?: (record: MappedRecord, info?: { /** Today in the business's time zone. */ today: string }) => RowIssue[];
  normalize?: (ctx: NormalizeContext, rows: NormalizeRow[]) => Promise<NormalizeResult>;
  /** Undo `normalize` for one import. Without it only raw rows are removed. */
  rollback?: (ctx: { tx: Prisma.TransactionClient; businessId: string; importId: string }) => Promise<void>;
};

export type IssueSeverity = "error" | "warning";

export type RowIssue = {
  code: string;
  severity: IssueSeverity;
  field?: string;
  message: string;
  value?: string;
};

export type SummaryIssue = {
  code: string;
  severity: IssueSeverity;
  field?: string;
  count: number;
  /** A few concrete rows, so the problem can be found in the file. */
  examples: { row: number; message: string; value?: string }[];
};

/** What the review screen shows after validation, and what an import leaves behind. */
export type ImportSummary = {
  totalRows: number;
  validRows: number;
  invalidRows: number;
  duplicateRows: number;
  /** Totals/summary rows skipped. */
  summaryRows: number;
  warningRows: number;
  /** Records that would be created / already exist. null when there is nothing to check against yet. */
  newRecords: number | null;
  existingRecords: number | null;
  dateRange: { from: string; to: string } | null;
  issues: SummaryIssue[];
  /** The same file (by content) was imported before. */
  duplicateFileOf: { importId: string; fileName: string; at: string } | null;
  /** Earlier imports of this report type covering some of the same dates. */
  overlaps: { importId: string; fileName: string; from: string; to: string }[];
  /** Set by the import step. */
  imported?: { created: number; updated: number; skipped: number; problems?: { count: number; examples: LoadProblem[] } };
};
