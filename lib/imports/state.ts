// Types and tiny helpers shared by the server and the wizard UI. Nothing here touches Node or the
// database, so client components can import it freely.
import type { Detection } from "./detect";
import type { MappingMatch } from "./mapping";
import type {
  ColumnMap,
  DateOrder,
  FieldType,
  ImportOptions,
  ImportSource,
  ImportSummary,
  Preview,
} from "./types";

/** The header is searched for within this many rows from the top of a file. */
export const HEADER_SCAN_ROWS = 50;

export const IMPORT_STATUSES = [
  "uploaded",
  "queued_validation",
  "validating",
  "ready",
  "queued_import",
  "importing",
  "complete",
  "failed",
  "cancelled",
  "rolled_back",
] as const;
export type ImportStatusName = (typeof IMPORT_STATUSES)[number];

/** The worker has, or is about to have, this import. */
export function isWorking(status: ImportStatusName): boolean {
  return status === "queued_validation" || status === "validating" || status === "queued_import" || status === "importing";
}

/** Statuses an import can still be discarded from (the worker doesn't have it yet). */
export function isDiscardable(status: ImportStatusName): boolean {
  return status === "uploaded" || status === "ready" || status === "failed" || status === "queued_validation" || status === "queued_import";
}

/** Nothing more will happen to an import in one of these statuses. */
export function isFinished(status: ImportStatusName): boolean {
  return status === "complete" || status === "cancelled" || status === "rolled_back";
}

export const STATUS_LABEL: Record<ImportStatusName, string> = {
  uploaded: "Awaiting mapping",
  queued_validation: "Queued",
  validating: "Validating",
  ready: "Ready to import",
  queued_import: "Queued",
  importing: "Importing",
  complete: "Complete",
  failed: "Failed",
  cancelled: "Cancelled",
  rolled_back: "Rolled back",
};

/** What gets saved as a mapping: which column feeds each field, and how each date field is read. */
export type StoredMapping = { fields: ColumnMap; dateOrders: Record<string, DateOrder> };

export type FieldInfo = { key: string; label: string; type: FieldType; required: boolean };

export type DefinitionInfo = {
  label: string;
  fields: FieldInfo[];
  /** The importer loads records into the data model. Without it the file is stored raw. */
  loads: boolean;
};

/** Everything the wizard needs to draw the current step. */
export type ImportState = {
  id: string;
  status: ImportStatusName;
  progress: number;
  stage: string | null;
  source: ImportSource;
  sourceLabel: string;
  reportType: string;
  reportLabel: string;
  fileName: string;
  fileSize: number;
  preview: Preview | null;
  options: ImportOptions | null;
  mapping: StoredMapping | null;
  definition: DefinitionInfo | null;
  suggestions: MappingMatch[];
  /** A saved mapping was applied automatically because this file has the shape it was saved for. */
  template: { name: string; version: number } | null;
  /** What the columns look like, when that differs from what the user selected. */
  detected: Detection | null;
  duplicateFileOf: ImportSummary["duplicateFileOf"];
  summary: ImportSummary | null;
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
};

export type HistoryRow = {
  id: string;
  fileName: string;
  sourceLabel: string;
  reportLabel: string;
  status: ImportStatusName;
  uploadedAt: string;
  uploadedBy: string;
  dateRange: { from: string; to: string } | null;
  rows: number;
  created: number;
  updated: number;
  skipped: number;
  errors: number;
  /** Rows set aside for being invalid or duplicated: what the rejected-rows download contains. */
  rejected: number;
  canRollback: boolean;
};

/** A report the app can interpret, so the source step can say which uploads feed the dashboards. */
export type DefinitionSummary = { source: ImportSource; reportType: string; label: string; loads: boolean };

export type SourceCard = {
  key: ImportSource;
  label: string;
  blurb: string;
  imports: number;
  lastImportAt: string | null;
  records: number;
  dateRange: { from: string; to: string } | null;
  /** Data from this source has reached the data model (not just the raw layer). */
  loaded: boolean;
};
