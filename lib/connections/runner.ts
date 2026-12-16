// Reading a platform and putting what it says through the import pipeline. A sync is an automated import: the platform's answer is written as the file
// its own export would be and goes through the same upload, check, confirm and load as a file a person uploads, so every guarantee of an import holds
// (raw rows kept, duplicates never counted twice, an exact undo in Import History). Plain Node: the worker runs this, so nothing here may import Next.js.
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { db } from "@/lib/db";
import { saveDrafts } from "@/lib/drafts/store";
import { saveJourneys } from "@/lib/attribution/store";
import { saveCatalog } from "@/lib/catalog/store";
import { saveClarity } from "@/lib/clarity/store";
import { applyGokwikPayments, refundsFromSettlements } from "@/lib/payments/gokwik";
import { cleanTraffic, saveTraffic } from "@/lib/traffic/store";
import { buildPreview } from "@/lib/imports/preview";
import { businessTimeZone, cancelImport, completeUpload, confirmImport, requestValidation, startImport } from "@/lib/imports/service";
import { resolveStoredPath, storedPathFor } from "@/lib/imports/storage";
import type { ImportSummary } from "@/lib/imports/types";
import { SPECS, type ConnectionSource } from "./catalog";
import { CONNECTORS, SYNCABLE_SOURCES, allowLocalConnectors } from "./connectors";
import { waybillsToTrack } from "./waybills";
import { STUCK_AFTER_MINUTES, nextAfterFailure, nextAfterSuccess } from "./schedule";
import { ConnectorError, type Connector, type SyncJob } from "./types";
import { openKeys, scrub } from "./vault";

export type Trigger = "manual" | "schedule";

export type RunDeps = {
  connectors: Partial<Record<ConnectionSource, Connector>>;
  now: () => Date;
  allowLocal: boolean;
  /** Waits for the importer to finish one stage of an import. In the worker that is the worker itself, so this watches the database. */
  advance: (importId: string, stage: "validate" | "import") => Promise<void>;
};

const WAIT_MS = 20 * 60_000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Waits for the worker's import loop (which is running beside this) to finish the stage. */
export async function waitForWorker(importId: string, stage: "validate" | "import"): Promise<void> {
  const done = stage === "validate" ? ["ready", "failed", "cancelled"] : ["complete", "failed", "rolled_back", "cancelled"];
  const stopAt = Date.now() + WAIT_MS;
  while (Date.now() < stopAt) {
    const row = await db.import.findUnique({ where: { id: importId }, select: { status: true } });
    if (!row || done.includes(row.status)) return;
    await sleep(1000);
  }
  throw new ConnectorError("The importer didn't finish in time. The sync will be tried again.");
}

export const defaultDeps = (): RunDeps => ({ connectors: CONNECTORS, now: () => new Date(), allowLocal: allowLocalConnectors(), advance: waitForWorker });

const stamp = (date: Date) => date.toISOString().slice(0, 16).replace("T", " ");

type Imported = { importId: string; created: number; updated: number; skipped: number; rejected: number };

/** One report through the pipeline, exactly as an upload goes. An import that doesn't get through is cancelled so it isn't left half-way in Import History. */
async function importJob(conn: { id: string; businessId: string; createdById: string; source: string }, job: SyncJob, deps: RunDeps): Promise<Imported> {
  const { businessId } = conn;
  const userId = conn.createdById;
  const label = SPECS[conn.source as ConnectionSource]?.label ?? conn.source;
  const row = await startImport({
    businessId,
    userId,
    source: job.source,
    reportType: job.reportType,
    fileName: `API sync - ${label} ${job.label} - ${stamp(deps.now())}.csv`,
    fileSize: Buffer.byteLength(job.csv),
  });
  try {
    const storagePath = storedPathFor(businessId, row.id, "csv");
    const absolute = resolveStoredPath(storagePath);
    mkdirSync(path.dirname(absolute), { recursive: true });
    writeFileSync(absolute, job.csv);
    const preview = await buildPreview({ path: absolute, ext: "csv" }, { timeZone: await businessTimeZone(businessId) });
    await completeUpload(businessId, row.id, { storagePath, checksum: createHash("sha256").update(job.csv).digest("hex"), size: Buffer.byteLength(job.csv), preview });

    await requestValidation(businessId, row.id, userId);
    await deps.advance(row.id, "validate");
    const reviewed = await db.import.findUniqueOrThrow({ where: { id: row.id }, select: { status: true, summary: true, errorMessage: true } });
    if (reviewed.status !== "ready") throw new ConnectorError(`The importer couldn't check what ${label} sent: ${reviewed.errorMessage ?? reviewed.status}.`);
    const summary = reviewed.summary as unknown as ImportSummary;
    if (summary.validRows === 0) {
      const first = summary.issues?.[0];
      throw new ConnectorError(`None of the ${summary.totalRows} rows ${label} sent could be imported${first ? `: ${first.examples?.[0]?.message ?? first.code}` : ""}.`);
    }

    await confirmImport(businessId, row.id, userId, { strategy: "update_existing", saveMapping: false });
    await deps.advance(row.id, "import");
    const done = await db.import.findUniqueOrThrow({ where: { id: row.id }, select: { status: true, summary: true, errorMessage: true } });
    if (done.status !== "complete") throw new ConnectorError(`The import of what ${label} sent didn't finish: ${done.errorMessage ?? done.status}.`);
    const imported = (done.summary as unknown as { imported?: { created: number; updated: number; skipped: number } }).imported;
    return { importId: row.id, created: imported?.created ?? 0, updated: imported?.updated ?? 0, skipped: imported?.skipped ?? 0, rejected: summary.invalidRows };
  } catch (error) {
    await cancelImport(businessId, row.id, userId).catch(() => undefined);
    throw error;
  }
}

const words = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
const describe = (imported: Imported) =>
  [`${words(imported.created, "new record", "new records")}, ${imported.updated} updated`, imported.rejected > 0 ? `${words(imported.rejected, "row", "rows")} the importer rejected` : ""].filter(Boolean).join("; ");

/** Takes the connection for this run, in one statement: two workers could never read the same connection at once. */
async function claim(id: string): Promise<boolean> {
  const claimed = await db.$queryRaw<{ id: string }[]>`UPDATE connections SET running_since = now(), sync_requested_at = NULL WHERE id = ${id} AND running_since IS NULL RETURNING id`;
  return claimed.length > 0;
}

export type Outcome = "skipped" | "ok" | "failing";

/**
 * Reads one connection now: asks the platform what changed, imports each report, and records how it went. A report that fails doesn't stop the others,
 * and the cursor only moves for reports that went through, so a failure is read again next time and nothing is skipped. Never throws.
 */
export async function runConnection(id: string, trigger: Trigger, deps: RunDeps = defaultDeps()): Promise<Outcome> {
  if (!(await claim(id))) return "skipped";
  const conn = await db.connection.findUniqueOrThrow({ where: { id } });
  const now = deps.now();
  let keys: Record<string, string> = {};
  const cursor: Record<string, string> = { ...((conn.cursor ?? {}) as Record<string, string>) };
  const problems: string[] = [];
  let attention = false;

  const fail = async (report: string, error: unknown) => {
    const message = scrub(error instanceof Error ? error.message : "Something went wrong.", keys);
    if (error instanceof ConnectorError && error.needsAttention) attention = true;
    problems.push(message);
    await db.syncRun.create({ data: { connectionId: id, businessId: conn.businessId, trigger, status: "failed", report, message, finishedAt: deps.now() } });
  };

  try {
    keys = openKeys(conn.sealedKeys);
    const connector = deps.connectors[conn.source as ConnectionSource];
    if (!connector) throw new ConnectorError("Automatic reading isn't built for this platform yet.", true);
    const latest = conn.source === "shopify" ? (await db.order.aggregate({ where: { businessId: conn.businessId }, _max: { orderDate: true } }))._max.orderDate : null;

    let jobs: SyncJob[] = [];
    try {
      const waybills = conn.source === "delhivery" ? await waybillsToTrack(db, conn.businessId, "delhivery") : undefined;
      jobs = await connector.collect({ keys, account: conn.accountRef, cursor, now, latestOrderAt: latest, waybills, allowLocal: deps.allowLocal });
    } catch (error) {
      await fail("connection", error);
    }

    for (const job of jobs) {
      const run = await db.syncRun.create({ data: { connectionId: id, businessId: conn.businessId, trigger, status: "running", report: job.report } });
      try {
        // A report that couldn't be read says why and fails alone; the others in this sync still go through.
        if (job.problem) throw new ConnectorError(job.problem);
        if (job.report === "drafts") {
          const written = await saveDrafts(db, conn.businessId, job.drafts ?? []);
          cursor[job.report] = job.cursor;
          await db.syncRun.update({ where: { id: run.id }, data: { status: written === 0 ? "nothing_new" : "ok", rowsFetched: job.rows, message: `${words(written, "draft order", "draft orders")} saved`, finishedAt: deps.now() } });
          continue;
        }
        if (job.report === "catalog") {
          const written = await saveCatalog(db, conn.businessId, job.catalog ?? []);
          cursor[job.report] = job.cursor;
          await db.syncRun.update({ where: { id: run.id }, data: { status: written === 0 ? "nothing_new" : "ok", rowsFetched: job.rows, message: `${words(written, "product", "products")} saved`, finishedAt: deps.now() } });
          continue;
        }
        if (job.report === "journeys") {
          const written = await saveJourneys(db, conn.businessId, job.journeys ?? []);
          cursor[job.report] = job.cursor;
          await db.syncRun.update({ where: { id: run.id }, data: { status: written === 0 ? "nothing_new" : "ok", rowsFetched: job.rows, message: `${words(written, "order source", "order sources")} saved`, finishedAt: deps.now() } });
          continue;
        }
        if (job.rows === 0) {
          cursor[job.report] = job.cursor;
          await db.syncRun.update({ where: { id: run.id }, data: { status: "nothing_new", message: "Nothing new since the last read.", finishedAt: deps.now() } });
          continue;
        }
        if (job.source === "clarity") {
          const written = await saveClarity(db, conn.businessId, job.cursor, job.clarity ?? []);
          cursor[job.report] = job.cursor;
          await db.syncRun.update({ where: { id: run.id }, data: { status: "ok", rowsFetched: job.rows, message: `${words(written, "insight row", "insight rows")} saved`, finishedAt: deps.now() } });
          continue;
        }
        if (job.source === "gokwik") {
          const result = await applyGokwikPayments(db, conn.businessId, { settlements: job.gokwik ?? [], refunds: refundsFromSettlements(job.gokwik ?? []) });
          cursor[job.report] = job.cursor;
          await db.syncRun.update({ where: { id: run.id }, data: { status: "ok", rowsFetched: job.rows, message: `${words(result.settledPayments, "payment", "payments")} with their fees, ${words(result.payouts, "payout", "payouts")}, ${words(result.refunds, "refund", "refunds")}`, finishedAt: deps.now() } });
          continue;
        }
        if (job.source === "ga4") {
          const written = await saveTraffic(db, conn.businessId, cleanTraffic(job.traffic ?? []));
          cursor[job.report] = job.cursor;
          await db.syncRun.update({ where: { id: run.id }, data: { status: "ok", rowsFetched: job.rows, message: `${words(written, "day and channel row", "day and channel rows")} saved`, finishedAt: deps.now() } });
          continue;
        }
        const imported = await importJob(conn, job, deps);
        cursor[job.report] = job.cursor;
        await db.syncRun.update({ where: { id: run.id }, data: { status: "ok", importId: imported.importId, rowsFetched: job.rows, message: describe(imported), finishedAt: deps.now() } });
      } catch (error) {
        const message = scrub(error instanceof Error ? error.message : "Something went wrong.", keys);
        if (error instanceof ConnectorError && error.needsAttention) attention = true;
        problems.push(message);
        await db.syncRun.update({ where: { id: run.id }, data: { status: "failed", rowsFetched: job.rows, message, finishedAt: deps.now() } });
      }
    }
  } catch (error) {
    await fail("connection", error);
  }

  const failed = problems.length > 0;
  const failures = failed ? conn.failures + 1 : 0;
  const finished = deps.now();
  await db.connection.update({
    where: { id },
    data: {
      cursor,
      lastSyncAt: finished,
      ...(failed ? {} : { lastSuccessAt: finished }),
      lastError: failed ? `${attention ? "Needs attention: " : ""}${problems[0]}` : null,
      status: failed ? "failing" : "ok",
      failures,
      nextRunAt: failed ? nextAfterFailure(finished, conn.intervalMinutes, failures, conn.source) : nextAfterSuccess(finished, conn.intervalMinutes),
      runningSince: null,
    },
  });
  return failed ? "failing" : "ok";
}

// ── The worker's timer ─────────────────────────────────────────────────────────────────────────

/** The connections whose time has come, or that someone asked to sync now, and aren't running. Platforms the app can't read yet are never due. */
export async function dueConnections(now: Date, limit = 20): Promise<{ id: string; trigger: Trigger }[]> {
  const rows = await db.connection.findMany({
    where: { runningSince: null, source: { in: SYNCABLE_SOURCES }, OR: [{ syncRequestedAt: { not: null } }, { autoSync: true, nextRunAt: { lte: now } }] },
    select: { id: true, syncRequestedAt: true },
    orderBy: [{ syncRequestedAt: { sort: "asc", nulls: "last" } }, { nextRunAt: "asc" }],
    take: limit,
  });
  return rows.map((row) => ({ id: row.id, trigger: row.syncRequestedAt ? ("manual" as const) : ("schedule" as const) }));
}

/** At start nothing of this program is running, so a connection still marked as running was cut off: it is released so it can be read again. */
export async function recoverStuckSyncs(): Promise<number> {
  const released = await db.connection.updateMany({ where: { runningSince: { not: null } }, data: { runningSince: null } });
  return released.count;
}

/** A sync that has been running far longer than any sync should is released too (the worker can be killed in the middle of one). */
export async function releaseLongRunning(now: Date): Promise<number> {
  const released = await db.connection.updateMany({ where: { runningSince: { lt: new Date(now.getTime() - STUCK_AFTER_MINUTES * 60_000) } }, data: { runningSince: null } });
  return released.count;
}

const MAX_AT_ONCE = 2;
let active = 0;

/** Starts whatever is due (up to two at once) and returns at once; the runs finish in the background. Returns how many it started. */
export async function syncTick(deps: RunDeps = defaultDeps(), log: (message: string) => void = () => undefined): Promise<number> {
  await releaseLongRunning(deps.now());
  const due = await dueConnections(deps.now());
  let started = 0;
  for (const item of due) {
    if (active >= MAX_AT_ONCE) break;
    active += 1;
    started += 1;
    void runConnection(item.id, item.trigger, deps)
      .then((outcome) => log(`connection ${item.id}: ${outcome}`))
      .catch((error) => log(`connection ${item.id}: crashed: ${error instanceof Error ? error.message : error}`))
      .finally(() => {
        active -= 1;
      });
  }
  return started;
}
