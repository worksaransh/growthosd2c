// The work the import worker does. Plain Node: nothing here may import Next.js or React.
import path from "node:path";
import { Prisma } from "@/generated/prisma/client";
import { refreshAlerts } from "@/lib/alerts/evaluate";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { iterateRows } from "./readers";
import { getDefinition } from "./registry";
import { businessTimeZone, findDuplicateByChecksum } from "./service";
import type { StoredMapping } from "./state";
import { resolveStoredPath } from "./storage";
import type { ImportOptions, ImportSummary, LoadProblem, NormalizeRow, Preview } from "./types";
import { ValidationRun, compileValidator, valueText } from "./validate";

const asJson = (value: unknown) => value as Prisma.InputJsonValue;

const WRITE_BATCH = 1000;
const READ_PAGE = 2000;
const LOAD_CHUNK = 1000;

export type Job = { id: string; kind: "validate" | "import" };

/**
 * Takes the oldest queued import and marks it running, in one statement. SKIP LOCKED means two
 * workers could never pick the same one.
 */
export async function claimNextJob(): Promise<Job | null> {
  const rows = await db.$queryRaw<Job[]>`
    UPDATE imports
    SET status = CASE status WHEN 'queued_validation' THEN 'validating'::"ImportStatus" ELSE 'importing'::"ImportStatus" END,
        started_at = now(), progress = 0, stage = 'Starting', error_message = NULL
    WHERE id = (
      SELECT id FROM imports
      WHERE status IN ('queued_validation', 'queued_import')
      ORDER BY created_at
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    )
    RETURNING id, CASE status WHEN 'validating' THEN 'validate' ELSE 'import' END AS kind`;
  return rows[0] ?? null;
}

/**
 * At startup nothing else is running, so anything still marked as running was cut off (the worker
 * was stopped or crashed). Re-queue it: validation starts by clearing its own rows, and loading starts
 * by taking back whatever the first attempt had already committed (see runImport), so running either
 * again is safe.
 */
export async function recoverStuckJobs(): Promise<number> {
  const validating = await db.import.updateMany({ where: { status: "validating" }, data: { status: "queued_validation", stage: "Resuming" } });
  const importing = await db.import.updateMany({ where: { status: "importing" }, data: { status: "queued_import", stage: "Resuming" } });
  return validating.count + importing.count;
}

function progressReporter(importId: string, stage: string) {
  let lastWrite = 0;
  let lastPercent = -1;
  return async (fraction: number) => {
    const percent = Math.max(0, Math.min(99, Math.floor(fraction * 100)));
    const now = Date.now();
    if (percent === lastPercent || now - lastWrite < 700) return;
    lastWrite = now;
    lastPercent = percent;
    await db.import.update({ where: { id: importId }, data: { progress: percent, stage } });
  };
}

function rawJsonOf(headers: string[], cells: string[]): Prisma.InputJsonObject {
  const raw: Record<string, string | string[]> = {};
  headers.forEach((header, index) => {
    raw[header] = cells[index] ?? "";
  });
  const extra = cells.slice(headers.length);
  if (extra.some((cell) => cell.trim() !== "")) raw._extra = extra;
  return raw;
}

const kindOf = (storagePath: string) => (path.extname(storagePath).toLowerCase() === ".xlsx" ? ("xlsx" as const) : ("csv" as const));

async function loadImport(importId: string) {
  const row = await db.import.findUniqueOrThrow({ where: { id: importId }, include: { dataSource: true, files: true } });
  const file = row.files[0];
  if (!file) throw new Error("This import has no file.");
  return {
    row,
    file,
    def: getDefinition(row.dataSource.type, row.reportType),
    preview: row.preview as unknown as Preview,
    options: row.options as unknown as ImportOptions,
    mapping: (row.columnMap ?? null) as StoredMapping | null,
    timeZone: await businessTimeZone(row.businessId),
  };
}

/**
 * Reads the whole file, checks every row against the mapping, and stores each one in the raw layer
 * with its verdict. Nothing reaches the data model yet: the user reviews the summary first.
 */
export async function runValidation(importId: string): Promise<void> {
  const { row, file, def, preview, options, mapping, timeZone } = await loadImport(importId);
  const headers = preview.columns.map((column) => column.header);

  await db.rawRecord.deleteMany({ where: { importId } });

  const run = new ValidationRun({ def, headers, columnMap: mapping?.fields ?? {}, options: { dateOrders: options.dateOrders }, timeZone });
  const report = progressReporter(importId, "Checking rows");

  let batch: Prisma.RawRecordCreateManyInput[] = [];
  const flush = async () => {
    if (batch.length === 0) return;
    await db.rawRecord.createMany({ data: batch, skipDuplicates: true });
    batch = [];
  };

  let seen = 0;
  const source = { path: resolveStoredPath(file.storagePath), ext: kindOf(file.storagePath), sheetName: options.sheetName };
  for await (const { rowNumber, cells } of iterateRows(source)) {
    if (rowNumber <= options.headerRow) continue;
    seen += 1;

    const verdict = run.process(rowNumber, cells);
    if (verdict) {
      batch.push({ importId, rowNumber, rawJson: rawJsonOf(headers, cells), status: verdict.status, errorReason: verdict.reason });
      if (batch.length >= WRITE_BATCH) await flush();
    }
    if (seen % 500 === 0) await report(seen / Math.max(1, preview.rowCount));
  }
  await flush();

  const range = run.dateRange() ?? (def || !preview.dateGuess ? null : { from: preview.dateGuess.from, to: preview.dateGuess.to });
  const overlaps = range
    ? await db.import.findMany({
        where: {
          businessId: row.businessId,
          dataSourceId: row.dataSourceId,
          reportType: row.reportType,
          status: "complete",
          id: { not: importId },
          dateRangeStart: { lte: new Date(range.to) },
          dateRangeEnd: { gte: new Date(range.from) },
        },
        select: { id: true, fileName: true, dateRangeStart: true, dateRangeEnd: true },
        orderBy: { createdAt: "desc" },
        take: 5,
      })
    : [];

  const { counts } = run;
  const summary: ImportSummary = {
    totalRows: counts.total,
    validRows: counts.valid,
    invalidRows: counts.invalid,
    duplicateRows: counts.duplicate,
    summaryRows: counts.summary,
    warningRows: counts.warning,
    // Counting what already exists needs the importer's own lookup, which an importer adds with its definition.
    newRecords: null,
    existingRecords: null,
    dateRange: range,
    issues: run.tally.toArray(),
    duplicateFileOf: await findDuplicateByChecksum(row.businessId, row.dataSourceId, file.checksum, importId),
    overlaps: overlaps.map((other) => ({
      importId: other.id,
      fileName: other.fileName,
      from: other.dateRangeStart!.toISOString().slice(0, 10),
      to: other.dateRangeEnd!.toISOString().slice(0, 10),
    })),
  };

  await db.import.update({
    where: { id: importId },
    data: {
      status: "ready",
      progress: 100,
      stage: null,
      summary: asJson(summary),
      rowCount: counts.total,
      errorCount: counts.invalid,
      skippedCount: counts.duplicate,
      dateRangeStart: range ? new Date(range.from) : null,
      dateRangeEnd: range ? new Date(range.to) : null,
    },
  });
}

/**
 * Loads the validated rows into the data model through the report's importer, a chunk at a time,
 * each chunk in its own transaction. Rows that belong together (an order's lines) are never split
 * across chunks. A report with no importer stays in the raw layer.
 */
export async function runImport(importId: string): Promise<void> {
  const { row, def, preview, options, mapping, timeZone } = await loadImport(importId);
  const summary = row.summary as unknown as ImportSummary;
  const headers = preview.columns.map((column) => column.header);

  let result = { created: 0, updated: 0, skipped: 0 };
  const problems: { count: number; examples: LoadProblem[] } = { count: 0, examples: [] };

  if (def?.normalize) {
    const normalize = def.normalize;
    // A restart (the worker was stopped or crashed mid-import) runs the whole import again. What the first attempt already
    // committed is taken back first, so the second starts clean: the counts come out right, and nothing that adds to a
    // row (ad spend) adds to it twice.
    if (def.rollback && (await db.importEffect.count({ where: { importId } })) > 0) {
      await db.$transaction((tx) => def.rollback!({ tx, businessId: row.businessId, importId }), { timeout: 300_000 });
    }
    const validate = compileValidator({ def, headers, columnMap: mapping?.fields ?? {}, options: { dateOrders: options.dateOrders }, timeZone });
    const report = progressReporter(importId, "Loading records");
    const groupOf = (record: NormalizeRow["record"]) => def.groupKey?.map((key) => valueText(record[key])).join("\u0001") ?? null;

    let buffer: NormalizeRow[] = [];
    let lastGroup: string | null = null;
    let processed = 0;
    const startedAt = new Date(); // one "now" for every chunk of this import

    const flush = async () => {
      if (buffer.length === 0) return;
      const rows = buffer;
      buffer = [];
      const done = await db.$transaction(
        (tx) => normalize({ tx, businessId: row.businessId, importId, timeZone, strategy: options.strategy, startedAt }, rows),
        { timeout: 120_000 },
      );
      result = { created: result.created + done.created, updated: result.updated + done.updated, skipped: result.skipped + done.skipped };
      for (const problem of done.problems ?? []) {
        problems.count += 1;
        if (problems.examples.length < 50) problems.examples.push(problem);
      }
    };

    try {
      let cursor: string | undefined;
      for (;;) {
        const page = await db.rawRecord.findMany({
          where: { importId, status: "valid" },
          orderBy: { rowNumber: "asc" },
          take: READ_PAGE,
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        });
        if (page.length === 0) break;

        for (const raw of page) {
          const stored = raw.rawJson as Record<string, string>;
          const outcome = validate(headers.map((header) => stored[header] ?? ""));
          if (outcome.kind !== "row") continue;

          const group = groupOf(outcome.record);
          if (buffer.length >= LOAD_CHUNK && (group === null || group !== lastGroup)) await flush();
          buffer.push({ rowNumber: raw.rowNumber, record: outcome.record });
          lastGroup = group;
          processed += 1;
        }
        cursor = page[page.length - 1].id;
        await report(processed / Math.max(1, summary.validRows));
      }
      await flush();
    } catch (error) {
      // Earlier chunks are already committed, so take back what this import wrote rather than leave half of it.
      if (def.rollback) {
        try {
          await db.$transaction((tx) => def.rollback!({ tx, businessId: row.businessId, importId }), { timeout: 300_000 });
        } catch (cleanup) {
          // Say so rather than leave half an import in the dashboards with no sign of it. Its record of what it wrote is
          // kept, so Import History still offers to roll it back.
          const first = error instanceof Error ? error.message : String(error);
          const second = cleanup instanceof Error ? cleanup.message : String(cleanup);
          throw new Error(`${first} Taking back what it had already loaded failed too (${second}), so some of its records are still in your data: roll this import back from Import History.`);
        }
      }
      throw error;
    }
  } else {
    // No importer for this report yet: the rows are safely stored in the raw layer and that is all.
    result = { created: summary.validRows, updated: 0, skipped: 0 };
  }

  await db.$transaction(async (tx) => {
    await tx.import.update({
      where: { id: importId },
      data: {
        status: "complete",
        progress: 100,
        stage: null,
        finishedAt: new Date(),
        newCount: result.created,
        updatedCount: result.updated,
        skippedCount: summary.duplicateRows + result.skipped,
        summary: asJson({ ...summary, imported: { ...result, ...(problems.count > 0 ? { problems } : {}) } }),
      },
    });
    // Only data that reached the data model counts as the source having data.
    if (def?.normalize) {
      await tx.dataSource.update({ where: { id: row.dataSourceId }, data: { lastImportAt: new Date(), status: "manual" } });
    }
    await recordAudit(tx, { userId: row.uploadedById, businessId: row.businessId, action: "import.completed", entity: "import", entityId: importId, after: result });
  });
  // New figures may cross a threshold (or bring one back inside it). Never fails the import.
  await refreshAlerts(row.businessId);
}

export async function markFailed(importId: string, error: unknown): Promise<void> {
  const detail = error instanceof Error ? error.message : String(error);
  await db.import.updateMany({
    where: { id: importId, status: { in: ["validating", "importing"] } },
    data: { status: "failed", stage: null, finishedAt: new Date(), errorMessage: `The file couldn't be processed: ${detail}`.slice(0, 500) },
  });
}
