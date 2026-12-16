import path from "node:path";
import { Prisma, type DataSourceType } from "@/generated/prisma/client";
import { refreshAlerts } from "@/lib/alerts/evaluate";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { SOURCES, getSource, isImportSource, isReportTypeOf, reportTypeLabel } from "./catalog";
import { detectReport } from "./detect";
import { ImportError } from "./errors";
import { headerFingerprint } from "./headers";
import { defaultDateOrders, missingRequired, reconcileMapping, suggestMapping } from "./mapping";
import { HEADER_SCAN_ROWS, buildPreview } from "./preview";
import { getDefinition, listDefinitions } from "./registry";
import { removeImportFiles, resolveStoredPath } from "./storage";
import {
  IMPORT_STATUSES,
  isDiscardable,
  isFinished,
  type DefinitionInfo,
  type HistoryRow,
  type ImportState,
  type ImportStatusName,
  type SourceCard,
  type StoredMapping,
} from "./state";
import type { ColumnMap, DateOrder, ImportDefinition, ImportOptions, ImportSource, ImportStrategy, Preview } from "./types";
import type { ImportSummary } from "./types";

const asJson = (value: unknown) => value as Prisma.InputJsonValue;

const INCLUDE = {
  dataSource: true,
  files: true,
  mapping: true,
  uploadedBy: { select: { email: true } },
} satisfies Prisma.ImportInclude;

type ImportRow = Prisma.ImportGetPayload<{ include: typeof INCLUDE }>;

const DATE_ORDERS: DateOrder[] = ["DMY", "MDY", "YMD"];

export async function businessTimeZone(businessId: string): Promise<string> {
  const business = await db.business.findUniqueOrThrow({ where: { id: businessId }, select: { timezone: true } });
  return business.timezone;
}

export async function findImport(businessId: string, importId: string): Promise<ImportRow> {
  const row = await db.import.findFirst({ where: { id: importId, businessId }, include: INCLUDE });
  if (!row) throw new ImportError(404, "That import doesn't exist.");
  return row;
}

function assertStatus(row: ImportRow, allowed: ImportStatusName[], doing: string): void {
  if (!allowed.includes(row.status)) {
    throw new ImportError(409, `This import can't be ${doing} right now. It is ${row.status.replace(/_/g, " ")}.`);
  }
}

function definitionFor(row: ImportRow): ImportDefinition | null {
  return getDefinition(row.dataSource.type, row.reportType);
}

function describeDefinition(def: ImportDefinition | null): DefinitionInfo | null {
  if (!def) return null;
  return {
    label: def.label,
    loads: !!def.normalize,
    fields: def.fields.map((field) => ({ key: field.key, label: field.label, type: field.type, required: !!field.required })),
  };
}

function sourceLabelOf(row: ImportRow): string {
  return row.dataSource.type === "custom" ? row.dataSource.displayName : (getSource(row.dataSource.type)?.label ?? row.dataSource.displayName);
}

function kindOfStoredPath(storagePath: string): "csv" | "xlsx" {
  return path.extname(storagePath).toLowerCase() === ".xlsx" ? "xlsx" : "csv";
}

// ── State ──────────────────────────────────────────────────────────────────────────────────────

/**
 * An earlier completed import of exactly the same file contents from the same source, if there is one.
 * It stays within the source on purpose: imports are granted per source, so naming another source's file
 * would show someone an import they aren't allowed to see.
 */
export async function findDuplicateByChecksum(
  businessId: string,
  dataSourceId: string,
  checksum: string | undefined,
  excludeImportId: string,
): Promise<ImportSummary["duplicateFileOf"]> {
  if (!checksum) return null;
  const earlier = await db.importFile.findFirst({
    where: { checksum, import: { businessId, dataSourceId, status: "complete", id: { not: excludeImportId } } },
    include: { import: { select: { id: true, fileName: true, finishedAt: true, createdAt: true } } },
    orderBy: { import: { createdAt: "desc" } },
  });
  if (!earlier) return null;
  return {
    importId: earlier.import.id,
    fileName: earlier.import.fileName,
    at: (earlier.import.finishedAt ?? earlier.import.createdAt).toISOString(),
  };
}

export async function toState(row: ImportRow): Promise<ImportState> {
  const def = definitionFor(row);
  const preview = (row.preview ?? null) as Preview | null;
  const showChecks = row.status === "uploaded" || row.status === "ready";

  return {
    id: row.id,
    status: row.status,
    progress: row.progress,
    stage: row.stage,
    source: row.dataSource.type,
    sourceLabel: sourceLabelOf(row),
    reportType: row.reportType,
    reportLabel: reportTypeLabel(row.dataSource.type, row.reportType),
    fileName: row.fileName,
    fileSize: row.fileSize,
    preview,
    options: (row.options ?? null) as ImportOptions | null,
    mapping: (row.columnMap ?? null) as StoredMapping | null,
    definition: describeDefinition(def),
    suggestions: def && preview ? suggestMapping(def, preview.columns).matches : [],
    template: row.mapping ? { name: row.mapping.name, version: row.mapping.version } : null,
    detected: preview && showChecks ? detectReport(preview.columns, listDefinitions()) : null,
    duplicateFileOf: showChecks ? await findDuplicateByChecksum(row.businessId, row.dataSourceId, row.files[0]?.checksum, row.id) : null,
    summary: (row.summary ?? null) as ImportSummary | null,
    error: row.errorMessage,
    createdAt: row.createdAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
  };
}

export async function getImportState(businessId: string, importId: string): Promise<ImportState> {
  return toState(await findImport(businessId, importId));
}

// ── Starting an import ─────────────────────────────────────────────────────────────────────────

async function resolveDataSource(businessId: string, source: ImportSource, sourceName: string | undefined) {
  if (source === "custom") {
    const displayName = (sourceName ?? "").trim().slice(0, 60);
    if (!displayName) throw new ImportError(400, "Give the source a name, such as the courier or tool the file came from.");
    return db.dataSource.upsert({
      where: { businessId_type_displayName: { businessId, type: "custom", displayName } },
      update: {},
      create: { businessId, type: "custom", displayName },
    });
  }
  const existing = await db.dataSource.findFirst({ where: { businessId, type: source } });
  return existing ?? db.dataSource.create({ data: { businessId, type: source, displayName: getSource(source)!.label } });
}

/** Creates the import record that an upload fills in. Call discardImport if the upload then fails. */
export async function startImport(args: {
  businessId: string;
  userId: string;
  source: string;
  sourceName?: string;
  reportType: string;
  fileName: string;
  fileSize: number;
}) {
  if (!isImportSource(args.source)) throw new ImportError(400, "Unknown data source.");
  if (!isReportTypeOf(args.source, args.reportType)) throw new ImportError(400, "That report type isn't available for this source.");

  const dataSource = await resolveDataSource(args.businessId, args.source, args.sourceName);
  const row = await db.import.create({
    data: {
      businessId: args.businessId,
      dataSourceId: dataSource.id,
      reportType: args.reportType,
      fileName: args.fileName.slice(0, 255),
      fileSize: args.fileSize,
      uploadedById: args.userId,
      status: "uploaded",
      stage: "Uploading",
    },
  });
  await recordAudit(db, {
    userId: args.userId,
    businessId: args.businessId,
    action: "import.upload_started",
    entity: "import",
    entityId: row.id,
    after: { fileName: row.fileName, source: args.source, reportType: args.reportType },
  });
  return row;
}

/** Records the stored file and the first look at it (columns, types, sample), and applies a saved mapping if this file's shape has one. */
export async function completeUpload(
  businessId: string,
  importId: string,
  upload: { storagePath: string; checksum: string; size: number; preview: Preview },
): Promise<ImportState> {
  const row = await findImport(businessId, importId);
  const def = definitionFor(row);
  const { preview } = upload;

  let mapping: StoredMapping | null = null;
  let templateId: string | null = null;
  if (def) {
    const template = await db.importMapping.findFirst({
      where: {
        dataSourceId: row.dataSourceId,
        reportType: row.reportType,
        headerFingerprint: headerFingerprint(preview.columns.map((column) => column.header)),
      },
      orderBy: { version: "desc" },
    });
    const saved = (template?.columnMap ?? null) as StoredMapping | null;
    const fields = reconcileMapping(def, preview.columns, saved?.fields ?? null);
    mapping = { fields, dateOrders: { ...defaultDateOrders(def, fields, preview.columns), ...(saved?.dateOrders ?? {}) } };
    templateId = template?.id ?? null;
  }

  const options: ImportOptions = {
    headerRow: preview.headerRow,
    sheetName: preview.sheetName,
    dateOrders: mapping?.dateOrders ?? {},
    strategy: "update_existing",
  };

  await db.$transaction([
    db.importFile.create({ data: { importId, storagePath: upload.storagePath, checksum: upload.checksum } }),
    db.import.update({
      where: { id: importId },
      data: {
        fileSize: upload.size,
        rowCount: preview.rowCount,
        preview: asJson(preview),
        options: asJson(options),
        columnMap: mapping ? asJson(mapping) : Prisma.DbNull,
        mappingId: templateId,
        stage: null,
      },
    }),
  ]);
  return getImportState(businessId, importId);
}

/** Removes an import that never got going, along with its file, and any custom source it alone created. */
export async function discardImport(businessId: string, importId: string): Promise<void> {
  const row = await db.import.findFirst({
    where: { id: importId, businessId },
    select: { dataSourceId: true, dataSource: { select: { type: true } } },
  });
  await db.import.deleteMany({ where: { id: importId, businessId } });
  await removeImportFiles(businessId, importId);

  if (row?.dataSource.type === "custom" && (await db.import.count({ where: { dataSourceId: row.dataSourceId } })) === 0) {
    await db.dataSource.deleteMany({ where: { id: row.dataSourceId } });
  }
}

// ── Mapping ────────────────────────────────────────────────────────────────────────────────────

function cleanMapping(def: ImportDefinition, preview: Preview, fields: ColumnMap): ColumnMap {
  const headers = new Set(preview.columns.map((column) => column.header));
  const clean: ColumnMap = Object.fromEntries(def.fields.map((field) => [field.key, null]));
  const used = new Set<string>();
  for (const [key, header] of Object.entries(fields)) {
    if (!def.fields.some((field) => field.key === key)) throw new ImportError(400, `"${key}" isn't a field of this report.`);
    if (header === null || header === "") continue;
    if (!headers.has(header)) throw new ImportError(400, `The file has no column called "${header}".`);
    if (used.has(header)) throw new ImportError(400, `"${header}" is mapped to more than one field.`);
    used.add(header);
    clean[key] = header;
  }
  return clean;
}

function cleanDateOrders(def: ImportDefinition, input: Record<string, DateOrder>): Record<string, DateOrder> {
  const orders: Record<string, DateOrder> = {};
  for (const field of def.fields) {
    if (field.type !== "date" && field.type !== "datetime") continue;
    const order = input[field.key];
    if (order !== undefined && !DATE_ORDERS.includes(order)) throw new ImportError(400, "Unknown date order.");
    orders[field.key] = order ?? "DMY";
  }
  return orders;
}

export type MappingInput = {
  fields?: ColumnMap;
  dateOrders?: Record<string, DateOrder>;
  headerRow?: number;
  sheetName?: string;
};

/** Saves the user's choices. Changing the header row or sheet re-reads the file and re-suggests the mapping. */
export async function saveMapping(businessId: string, importId: string, input: MappingInput): Promise<ImportState> {
  const row = await findImport(businessId, importId);
  assertStatus(row, ["uploaded", "ready", "failed"], "edited");

  const def = definitionFor(row);
  let preview = row.preview as Preview | null;
  const options = row.options as ImportOptions | null;
  const file = row.files[0];
  if (!preview || !options || !file) throw new ImportError(409, "This import has no file yet.");

  const sheetName = input.sheetName ?? options.sheetName;
  // Another sheet has its own layout, so unless the user says where its header is, it is looked for afresh.
  const headerRow = input.headerRow ?? (sheetName === options.sheetName ? options.headerRow : undefined);
  if (headerRow !== undefined && (!Number.isInteger(headerRow) || headerRow < 1 || headerRow > HEADER_SCAN_ROWS)) {
    throw new ImportError(400, `The header row must be between 1 and ${HEADER_SCAN_ROWS}.`);
  }
  if (sheetName !== undefined && preview.sheetNames && !preview.sheetNames.includes(sheetName)) {
    throw new ImportError(400, `The workbook has no sheet called "${sheetName}".`);
  }

  let mapping = (row.columnMap ?? null) as StoredMapping | null;
  const reread = headerRow !== options.headerRow || sheetName !== options.sheetName;
  if (reread) {
    try {
      preview = await buildPreview(
        { path: resolveStoredPath(file.storagePath), ext: kindOfStoredPath(file.storagePath), sheetName },
        { headerRow, timeZone: await businessTimeZone(businessId) },
      );
    } catch (error) {
      throw new ImportError(422, error instanceof Error ? error.message : "That file couldn't be read.");
    }
    if (def) {
      const fields = reconcileMapping(def, preview.columns, null);
      mapping = { fields, dateOrders: defaultDateOrders(def, fields, preview.columns) };
    }
  } else if (def) {
    const fields = cleanMapping(def, preview, input.fields ?? mapping?.fields ?? {});
    const dateOrders = cleanDateOrders(def, { ...defaultDateOrders(def, fields, preview.columns), ...mapping?.dateOrders, ...input.dateOrders });
    mapping = { fields, dateOrders };
  }

  const next: ImportOptions = { ...options, headerRow: preview.headerRow, sheetName: preview.sheetName, dateOrders: mapping?.dateOrders ?? {} };
  await db.import.update({
    where: { id: importId },
    data: {
      preview: asJson(preview),
      options: asJson(next),
      columnMap: mapping ? asJson(mapping) : Prisma.DbNull,
      rowCount: preview.rowCount,
      status: "uploaded",
      summary: Prisma.DbNull,
      progress: 0,
      stage: null,
      errorMessage: null,
    },
  });
  return getImportState(businessId, importId);
}

// ── Moving an import through the pipeline ──────────────────────────────────────────────────────

export async function requestValidation(businessId: string, importId: string, userId: string): Promise<ImportState> {
  const row = await findImport(businessId, importId);
  assertStatus(row, ["uploaded", "ready", "failed"], "validated");

  const def = definitionFor(row);
  if (def) {
    const mapping = row.columnMap as StoredMapping | null;
    const missing = missingRequired(def, mapping?.fields ?? {});
    if (missing.length > 0) {
      throw new ImportError(400, `Map these required fields first: ${missing.map((field) => field.label).join(", ")}.`);
    }
  }

  const queued = await db.import.updateMany({
    where: { id: importId, businessId, status: { in: ["uploaded", "ready", "failed"] } },
    data: { status: "queued_validation", progress: 0, stage: "Waiting for the importer", summary: Prisma.DbNull, errorMessage: null },
  });
  if (queued.count === 0) throw new ImportError(409, "This import was changed by someone else. Reload and try again.");

  await recordAudit(db, { userId, businessId, action: "import.validation_requested", entity: "import", entityId: importId });
  return getImportState(businessId, importId);
}

function sameMapping(a: StoredMapping, b: StoredMapping): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Remembers this mapping for the file's shape, as a new version only when it actually differs from the latest. */
async function saveMappingTemplate(row: ImportRow, mapping: StoredMapping, preview: Preview): Promise<string> {
  const fingerprint = headerFingerprint(preview.columns.map((column) => column.header));
  const where = { dataSourceId: row.dataSourceId, reportType: row.reportType, headerFingerprint: fingerprint };
  const latest = await db.importMapping.findFirst({ where, orderBy: { version: "desc" } });
  if (latest && sameMapping(latest.columnMap as StoredMapping, mapping)) return latest.id;

  const created = await db.$transaction(async (tx) => {
    await tx.importMapping.updateMany({ where, data: { isDefault: false } });
    return tx.importMapping.create({
      data: {
        ...where,
        name: `${sourceLabelOf(row)} ${reportTypeLabel(row.dataSource.type, row.reportType)} mapping`,
        version: (latest?.version ?? 0) + 1,
        columnMap: asJson(mapping),
        isDefault: true,
      },
    });
  });
  return created.id;
}

export async function confirmImport(
  businessId: string,
  importId: string,
  userId: string,
  choice: { strategy: ImportStrategy; saveMapping: boolean },
): Promise<ImportState> {
  const row = await findImport(businessId, importId);
  assertStatus(row, ["ready"], "started");

  const summary = row.summary as ImportSummary | null;
  if (!summary || summary.validRows === 0) throw new ImportError(400, "There are no valid rows to import.");
  if (choice.strategy !== "update_existing" && choice.strategy !== "skip_existing") throw new ImportError(400, "Unknown import strategy.");

  const preview = row.preview as Preview;
  const mapping = row.columnMap as StoredMapping | null;
  let mappingId = row.mappingId;
  if (mapping && choice.saveMapping) mappingId = await saveMappingTemplate(row, mapping, preview);

  const options = { ...(row.options as ImportOptions), strategy: choice.strategy };
  const queued = await db.import.updateMany({
    where: { id: importId, businessId, status: "ready" },
    data: { status: "queued_import", options: asJson(options), mappingId, progress: 0, stage: "Waiting for the importer", errorMessage: null },
  });
  if (queued.count === 0) throw new ImportError(409, "This import was changed by someone else. Reload and try again.");

  await recordAudit(db, {
    userId,
    businessId,
    action: "import.confirmed",
    entity: "import",
    entityId: importId,
    after: { strategy: choice.strategy, validRows: summary.validRows },
  });
  return getImportState(businessId, importId);
}

const DISCARDABLE = IMPORT_STATUSES.filter(isDiscardable);

export async function cancelImport(businessId: string, importId: string, userId: string): Promise<void> {
  const row = await findImport(businessId, importId);
  assertStatus(row, DISCARDABLE, "cancelled");

  const cancelled = await db.import.updateMany({
    where: { id: importId, businessId, status: { in: DISCARDABLE } },
    data: { status: "cancelled", stage: null, finishedAt: new Date() },
  });
  if (cancelled.count === 0) throw new ImportError(409, "The importer has already picked this one up, so it can't be cancelled now.");

  await db.rawRecord.deleteMany({ where: { importId } });
  await removeImportFiles(businessId, importId);
  await recordAudit(db, { userId, businessId, action: "import.cancelled", entity: "import", entityId: importId, before: { fileName: row.fileName } });
}

/**
 * Undoes a completed import (or a failed one that left part of its data behind): what it loaded into the data model, then
 * its raw rows. It is refused while a LATER import has changed any of the same records, because undoing this one would
 * silently undo that one's changes too (an order this import created and a newer import updated would be deleted along
 * with the newer values, while the newer import still says it is complete).
 */
export async function rollbackImport(businessId: string, importId: string, userId: string): Promise<void> {
  const row = await findImport(businessId, importId);
  assertStatus(row, ["complete", "failed"], "rolled back");
  if (row.status === "failed" && (await db.importEffect.count({ where: { importId } })) === 0) {
    throw new ImportError(409, "Nothing from this import was loaded, so there is nothing to roll back.");
  }

  const def = definitionFor(row);
  if (def?.normalize && !def.rollback) {
    throw new ImportError(409, "This kind of import can't be rolled back automatically yet.");
  }

  await db.$transaction(async (tx) => {
    const claimed = await tx.import.updateMany({ where: { id: importId, businessId, status: row.status }, data: { status: "rolled_back", finishedAt: new Date() } });
    if (claimed.count === 0) throw new ImportError(409, "This import was changed by someone else. Reload and try again.");

    const running = await tx.import.count({ where: { businessId, dataSourceId: row.dataSourceId, id: { not: importId }, status: { in: ["queued_import", "importing"] } } });
    if (running > 0) throw new ImportError(409, "Another import from this source is still loading. Wait for it to finish, then roll this one back.");

    const newer = await tx.$queryRaw<{ file_name: string }[]>(Prisma.sql`
      SELECT li.file_name
      FROM imports li
      WHERE li.business_id = ${businessId} AND li.id <> ${importId} AND li.status = 'complete'
        AND COALESCE(li.finished_at, li.created_at) > ${row.finishedAt ?? row.createdAt}
        AND EXISTS (
          SELECT 1 FROM import_effects mine
          JOIN import_effects later ON later.entity = mine.entity AND later.entity_id = mine.entity_id
          WHERE mine.import_id = ${importId} AND later.import_id = li.id
        )
      ORDER BY li.created_at LIMIT 3`);
    if (newer.length > 0) {
      const names = newer.map((other) => `"${other.file_name}"`).join(", ");
      throw new ImportError(409, `Roll back ${names} first. It came after this import and changed some of the same records, so undoing this one would undo its changes too.`);
    }

    await def?.rollback?.({ tx, businessId, importId });
    await tx.rawRecord.deleteMany({ where: { importId } });

    // If this was the only import that loaded data for the source, the source no longer has any.
    if (def?.normalize) {
      const remaining = await tx.import.aggregate({
        where: { dataSourceId: row.dataSourceId, status: "complete", id: { not: importId } },
        _max: { finishedAt: true },
      });
      await tx.dataSource.update({ where: { id: row.dataSourceId }, data: { lastImportAt: remaining._max.finishedAt } });
    }
    await recordAudit(tx, { userId, businessId, action: "import.rolled_back", entity: "import", entityId: importId, before: { fileName: row.fileName } });
  }, { timeout: 300_000 }); // undoing a big import can take a while; the default five seconds is for small work
  // The figures just changed back: an alert they had raised may no longer hold. Never fails the rollback.
  await refreshAlerts(businessId);
}

// ── Listings ───────────────────────────────────────────────────────────────────────────────────

export const HISTORY_PAGE_SIZE = 20;

const HISTORY_INCLUDE = { dataSource: true, uploadedBy: { select: { email: true } }, _count: { select: { effects: true } } } satisfies Prisma.ImportInclude;

function toHistoryRow(row: Prisma.ImportGetPayload<{ include: typeof HISTORY_INCLUDE }>): HistoryRow {
  const def = getDefinition(row.dataSource.type, row.reportType);
  const day = (date: Date) => date.toISOString().slice(0, 10);
  const summary = (row.summary ?? null) as ImportSummary | null;
  return {
    id: row.id,
    fileName: row.fileName,
    sourceLabel: row.dataSource.type === "custom" ? row.dataSource.displayName : (getSource(row.dataSource.type)?.label ?? row.dataSource.displayName),
    reportLabel: reportTypeLabel(row.dataSource.type, row.reportType),
    status: row.status,
    uploadedAt: row.createdAt.toISOString(),
    uploadedBy: row.uploadedBy.email,
    dateRange: row.dateRangeStart && row.dateRangeEnd ? { from: day(row.dateRangeStart), to: day(row.dateRangeEnd) } : null,
    rows: row.rowCount,
    created: row.newCount,
    updated: row.updatedCount,
    skipped: row.skippedCount,
    errors: row.errorCount,
    rejected: summary ? summary.invalidRows + summary.duplicateRows : 0,
    // A failed import that had already loaded some of its records can be rolled back too.
    canRollback: (row.status === "complete" || (row.status === "failed" && row._count.effects > 0)) && (!def?.normalize || !!def.rollback),
  };
}

/** Narrows a listing to the sources a person may see, when they may only import some of them. */
const onlySources = (sources: readonly string[] | undefined) =>
  sources === undefined ? {} : { dataSource: { type: { in: [...sources] as DataSourceType[] } } };

export async function listImports(
  businessId: string,
  page: number,
  sources?: readonly string[],
): Promise<{ rows: HistoryRow[]; total: number; pages: number }> {
  const where = { businessId, status: { not: "cancelled" as const }, ...onlySources(sources) };
  const [rows, total] = await Promise.all([
    db.import.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (Math.max(1, page) - 1) * HISTORY_PAGE_SIZE,
      take: HISTORY_PAGE_SIZE,
      include: HISTORY_INCLUDE,
    }),
    db.import.count({ where }),
  ]);
  return { total, pages: Math.max(1, Math.ceil(total / HISTORY_PAGE_SIZE)), rows: rows.map(toHistoryRow) };
}

/** Imports that were started but not finished, so the Import Center can offer to pick them back up. */
export async function listUnfinished(businessId: string, sources?: readonly string[]): Promise<HistoryRow[]> {
  const open = IMPORT_STATUSES.filter((status) => !isFinished(status));
  const rows = await db.import.findMany({
    where: { businessId, status: { in: open }, ...onlySources(sources) },
    orderBy: { createdAt: "desc" },
    take: 20,
    include: HISTORY_INCLUDE,
  });
  return rows.map(toHistoryRow);
}

/** One card per source for the Import Center: what has been uploaded and what period it covers. */
export async function sourceCards(businessId: string): Promise<SourceCard[]> {
  const [dataSources, stats] = await Promise.all([
    db.dataSource.findMany({ where: { businessId } }),
    db.import.groupBy({
      by: ["dataSourceId"],
      where: { businessId, status: "complete" },
      _count: { _all: true },
      _sum: { newCount: true, updatedCount: true },
      _min: { dateRangeStart: true },
      _max: { dateRangeEnd: true, finishedAt: true },
    }),
  ]);
  const statsById = new Map(stats.map((stat) => [stat.dataSourceId, stat]));

  return SOURCES.map((info) => {
    const owned = dataSources.filter((source) => source.type === info.key);
    const mine = owned.map((source) => statsById.get(source.id)).filter((stat) => stat !== undefined);
    const dates = (pick: (stat: (typeof mine)[number]) => Date | null | undefined) => mine.map(pick).filter((d): d is Date => !!d);
    const starts = dates((stat) => stat._min.dateRangeStart);
    const ends = dates((stat) => stat._max.dateRangeEnd);
    const finished = dates((stat) => stat._max.finishedAt);
    const day = (d: Date) => d.toISOString().slice(0, 10);

    return {
      key: info.key,
      label: info.label,
      blurb: info.blurb,
      imports: mine.reduce((sum, stat) => sum + stat._count._all, 0),
      lastImportAt: finished.length ? new Date(Math.max(...finished.map((d) => d.getTime()))).toISOString() : null,
      records: mine.reduce((sum, stat) => sum + (stat._sum.newCount ?? 0) + (stat._sum.updatedCount ?? 0), 0),
      dateRange: starts.length && ends.length ? { from: day(new Date(Math.min(...starts.map((d) => d.getTime())))), to: day(new Date(Math.max(...ends.map((d) => d.getTime())))) } : null,
      loaded: owned.some((source) => source.lastImportAt !== null),
    };
  });
}
