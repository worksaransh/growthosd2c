// What people do on the Connections screen: save a key (checked with the platform first), see how a connection is doing, change how often it is read,
// ask for a sync now, and remove it. Each function re-checks who is asking (the screens hide buttons; this is what stops a request) and writes to the
// activity log. A key goes in sealed and never comes back out.
import { AccessError } from "@/lib/access/errors";
import type { CurrentUser } from "@/lib/access/current-user";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { DEFAULT_INTERVAL_MINUTES, INTERVAL_CHOICES, SPECS, cleanAccount, cleanKeys, isConnectionSource, type ConnectionSource } from "./catalog";
import { CONNECTORS, allowLocalConnectors } from "./connectors";
import { describeWait } from "./schedule";
import type { Connector } from "./types";
import { hintOf, openKeys, sealKeys } from "./vault";

export type ConnectionActor = Pick<CurrentUser, "id" | "businessId" | "permissions">;

export type Deps = { connectors?: Partial<Record<ConnectionSource, Connector>>; allowLocal?: boolean; now?: () => Date };

const need = (actor: ConnectionActor) => {
  if (!actor.permissions.includes("admin.users")) throw new AccessError(403, "Your role can't manage connections. Ask an Owner or an Admin.");
};

const connectorFor = (source: ConnectionSource, deps: Deps): Connector | undefined => (deps.connectors ?? CONNECTORS)[source];
const localOk = (deps: Deps) => deps.allowLocal ?? allowLocalConnectors();

export type SyncRunRow = { id: string; report: string; status: string; trigger: string; startedAt: string; finishedAt: string | null; rowsFetched: number; message: string | null; importId: string | null };

export type ConnectionRow = {
  id: string;
  source: ConnectionSource;
  accountRef: string;
  keyHint: string | null;
  autoSync: boolean;
  intervalMinutes: number;
  status: "never" | "ok" | "failing";
  /** The platform can be read by the app; false means the keys are saved for later. */
  syncs: boolean;
  running: boolean;
  syncRequested: boolean;
  lastSyncAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  nextRun: string;
  recent: SyncRunRow[];
};

export async function listConnections(businessId: string, now: Date = new Date()): Promise<ConnectionRow[]> {
  const rows = await db.connection.findMany({
    where: { businessId },
    orderBy: [{ source: "asc" }, { createdAt: "asc" }],
    include: { runs: { orderBy: { startedAt: "desc" }, take: 6 } },
  });
  return rows.flatMap((row) => {
    if (!isConnectionSource(row.source)) return [];
    const syncs = CONNECTORS[row.source] !== undefined;
    return [
      {
        id: row.id,
        source: row.source,
        accountRef: row.accountRef,
        keyHint: row.keyHint,
        autoSync: row.autoSync,
        intervalMinutes: row.intervalMinutes,
        status: row.status === "ok" || row.status === "failing" ? row.status : "never",
        syncs,
        running: row.runningSince !== null,
        syncRequested: row.syncRequestedAt !== null,
        lastSyncAt: row.lastSyncAt?.toISOString() ?? null,
        lastSuccessAt: row.lastSuccessAt?.toISOString() ?? null,
        lastError: row.lastError,
        nextRun: !syncs ? "not read automatically yet" : row.syncRequestedAt ? "as soon as the importer is free" : row.autoSync ? describeWait(row.nextRunAt, now) : "automatic reading is off",
        recent: row.runs.map((run) => ({
          id: run.id,
          report: run.report,
          status: run.status,
          trigger: run.trigger,
          startedAt: run.startedAt.toISOString(),
          finishedAt: run.finishedAt?.toISOString() ?? null,
          rowsFetched: run.rowsFetched,
          message: run.message,
          importId: run.importId,
        })),
      },
    ];
  });
}

async function mine(actor: ConnectionActor, id: string) {
  const row = await db.connection.findFirst({ where: { id, businessId: actor.businessId } });
  if (!row || !isConnectionSource(row.source)) throw new AccessError(404, "That connection doesn't exist.");
  return { ...row, source: row.source as ConnectionSource };
}

export type SaveInput = { source: unknown; account: unknown; keys: unknown; autoSync?: unknown; intervalMinutes?: unknown };

/**
 * Saves a platform's key for this brand. For a platform the app reads, the key is tried first and only a key that works is kept, so a mistyped
 * one is caught here and not at three in the morning. Saving the same account again replaces its key. The first read happens at once.
 */
export async function saveConnection(actor: ConnectionActor, input: SaveInput, deps: Deps = {}): Promise<{ id: string; detail: string }> {
  need(actor);
  if (!isConnectionSource(input.source)) throw new AccessError(400, "Choose a platform.");
  const source = input.source;
  const account = cleanAccount(source, typeof input.account === "string" ? input.account : "", { allowLocal: localOk(deps) });
  if (!account.ok) throw new AccessError(400, account.error);
  const keys = cleanKeys(source, input.keys !== null && typeof input.keys === "object" ? (input.keys as Record<string, unknown>) : {});
  if (!keys.ok) throw new AccessError(400, keys.error);
  const interval = input.intervalMinutes === undefined ? DEFAULT_INTERVAL_MINUTES[source] : Number(input.intervalMinutes);
  if (!(INTERVAL_CHOICES as readonly number[]).includes(interval)) throw new AccessError(400, "Choose how often to read it from the list.");
  const autoSync = input.autoSync === undefined ? true : input.autoSync === true;

  const connector = connectorFor(source, deps);
  let detail = `Saved. ${SPECS[source].label} isn't read automatically yet, so the key is kept safely until it is.`;
  if (connector) {
    const check = await connector.verify(keys.value, account.value, { allowLocal: localOk(deps) });
    if (!check.ok) throw new AccessError(400, check.error);
    detail = check.detail;
  }

  const now = (deps.now ?? (() => new Date()))();
  const sealedKeys = sealKeys(keys.value);
  const keyHint = hintOf(source, keys.value);
  const existing = await db.connection.findUnique({ where: { businessId_source_accountRef: { businessId: actor.businessId, source, accountRef: account.value } }, select: { id: true } });
  const common = { sealedKeys, keyHint, status: "never", lastError: null, failures: 0, ...(connector ? { nextRunAt: now, syncRequestedAt: now } : { nextRunAt: null, syncRequestedAt: null }) };

  return db.$transaction(async (tx) => {
    const saved = existing
      ? await tx.connection.update({ where: { id: existing.id }, data: { ...common, autoSync, intervalMinutes: interval } })
      : await tx.connection.create({ data: { ...common, businessId: actor.businessId, source, accountRef: account.value, autoSync, intervalMinutes: interval, createdById: actor.id } });
    await recordAudit(tx, {
      userId: actor.id,
      businessId: actor.businessId,
      action: "connection.saved",
      entity: "connection",
      entityId: saved.id,
      after: { source, account: account.value, keyHint: keyHint ?? "", replaced: existing !== null },
    });
    return { id: saved.id, detail };
  });
}

/** Tries the saved key again and says what it opens, or why it doesn't. Nothing is changed. */
export async function testConnection(actor: ConnectionActor, id: string, deps: Deps = {}): Promise<{ ok: boolean; message: string }> {
  need(actor);
  const row = await mine(actor, id);
  const connector = connectorFor(row.source, deps);
  if (!connector) return { ok: true, message: `The key is saved. ${SPECS[row.source].label} isn't read automatically yet, so there is nothing to try it on.` };
  let keys: Record<string, string>;
  try {
    keys = openKeys(row.sealedKeys);
  } catch {
    return { ok: false, message: "The saved key can't be read any more (the app's secret changed). Replace the key on this screen." };
  }
  const result = await connector.verify(keys, row.accountRef, { allowLocal: localOk(deps) });
  return result.ok ? { ok: true, message: result.detail } : { ok: false, message: result.error };
}

export async function setSchedule(actor: ConnectionActor, id: string, input: { autoSync: unknown; intervalMinutes: unknown }): Promise<void> {
  need(actor);
  const row = await mine(actor, id);
  const interval = Number(input.intervalMinutes);
  if (!(INTERVAL_CHOICES as readonly number[]).includes(interval)) throw new AccessError(400, "Choose how often to read it from the list.");
  const autoSync = input.autoSync === true;
  if (autoSync === row.autoSync && interval === row.intervalMinutes) return;
  await db.$transaction(async (tx) => {
    await tx.connection.update({ where: { id }, data: { autoSync, intervalMinutes: interval, nextRunAt: autoSync ? new Date(Date.now() + 60_000) : row.nextRunAt } });
    await recordAudit(tx, {
      userId: actor.id,
      businessId: actor.businessId,
      action: "connection.schedule",
      entity: "connection",
      entityId: id,
      after: { source: row.source, account: row.accountRef, autoSync, intervalMinutes: interval },
    });
  });
}

/** "Sync now": the background importer picks it up within a minute. Asking while one is running or already asked for does nothing. */
export async function requestSync(actor: ConnectionActor, id: string): Promise<{ queued: boolean }> {
  need(actor);
  const row = await mine(actor, id);
  if (!CONNECTORS[row.source]) throw new AccessError(400, `${SPECS[row.source].label} isn't read automatically yet. Import its report as a file.`);
  if (row.runningSince || row.syncRequestedAt) return { queued: false };
  await db.$transaction(async (tx) => {
    await tx.connection.update({ where: { id }, data: { syncRequestedAt: new Date() } });
    await recordAudit(tx, { userId: actor.id, businessId: actor.businessId, action: "connection.sync_requested", entity: "connection", entityId: id, after: { source: row.source, account: row.accountRef } });
  });
  return { queued: true };
}

/** "Sync all now" for the brand. */
export async function requestSyncAll(actor: ConnectionActor): Promise<{ queued: number }> {
  need(actor);
  const rows = await db.connection.findMany({ where: { businessId: actor.businessId, runningSince: null, syncRequestedAt: null }, select: { id: true, source: true } });
  let queued = 0;
  for (const row of rows) {
    if (!CONNECTORS[row.source as ConnectionSource]) continue;
    await requestSync(actor, row.id);
    queued += 1;
  }
  return { queued };
}

export async function removeConnection(actor: ConnectionActor, id: string): Promise<void> {
  need(actor);
  const row = await mine(actor, id);
  await db.$transaction(async (tx) => {
    await tx.connection.delete({ where: { id } });
    await recordAudit(tx, { userId: actor.id, businessId: actor.businessId, action: "connection.removed", entity: "connection", entityId: id, before: { source: row.source, account: row.accountRef } });
  });
}
