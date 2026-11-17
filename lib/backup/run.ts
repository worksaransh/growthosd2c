// Backing up the database, and proving the backup can be restored. Plain Node (the worker, the backup script and the Backups screen all run it): nothing
// here imports Next.js.
//
//   1. A consistent snapshot of the database is taken and every table's rows are counted in it.
//   2. pg_dump writes that same snapshot to a file (custom format, compressed).
//   3. The file is restored into a scratch database and every table's rows are counted again. The two must match exactly: a backup that doesn't
//      restore, or restores short, is reported as failed and is not counted as a backup.
//   4. The scratch database is dropped, the result is written beside the file, and copies beyond the retention policy are removed.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { uploadRoot } from "@/lib/imports/storage";
import { backupDue, backupName, compareCounts, parseBackupName, policyFromEnv, selectToKeep, type BackupPolicy, type TableCounts } from "./policy";

export type BackupRecord = {
  name: string;
  createdAt: string;
  sizeBytes: number;
  sha256: string;
  database: string;
  tables: number;
  rows: number;
  /** True only when the file was restored into a scratch database and matched the live one table by table. */
  verified: boolean;
  verifiedAt: string | null;
  problems: string[];
};

export type BackupResult = { ok: true; record: BackupRecord; removed: string[] } | { ok: false; step: string; message: string };

export type BackupOptions = {
  databaseUrl?: string;
  /** The folder the copies go in. Default: <uploads>/backups/auto. */
  dir?: string;
  policy?: BackupPolicy;
  now?: () => Date;
  log?: (message: string) => void;
};

// Runtime folders, not part of the build: the comments keep the bundler from trying to trace them (the production build fails on the Postgres folder, which it may not read).
export const defaultBackupDir = (): string => path.join(/*turbopackIgnore: true*/ uploadRoot(), "backups", "auto");

export function postgresBin(env: NodeJS.ProcessEnv = process.env): string {
  if (env.PG_BIN) return env.PG_BIN;
  for (const version of [18, 17, 16, 15]) {
    const dir = ["C:", "Program Files", "PostgreSQL", String(version), "bin"].join("\\");
    if (existsSync(/*turbopackIgnore: true*/ dir)) return dir;
  }
  return "";
}
const tool = (name: string) => {
  const bin = postgresBin();
  return bin ? path.join(/*turbopackIgnore: true*/ bin, process.platform === "win32" ? `${name}.exe` : name) : name;
};

type Connection = { host: string; port: string; user: string; password: string; database: string };
export function parseUrl(url: string): Connection {
  const parsed = new URL(url);
  return { host: parsed.hostname, port: parsed.port || "5432", user: decodeURIComponent(parsed.username), password: decodeURIComponent(parsed.password), database: parsed.pathname.slice(1) };
}
const clientFor = (connection: Connection, database = connection.database) => new pg.Client({ host: connection.host, port: Number(connection.port), user: connection.user, password: connection.password, database });
const quote = (identifier: string) => `"${identifier.replace(/"/g, '""')}"`;

function run(command: string, args: string[], connection: Connection, timeoutMs = 15 * 60_000): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { env: { ...process.env, PGPASSWORD: connection.password }, windowsHide: true });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    const timer = setTimeout(() => child.kill(), timeoutMs);
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ code: null, output: `${output}${error.message}` });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, output });
    });
  });
}

const base = (connection: Connection) => ["-h", connection.host, "-p", connection.port, "-U", connection.user];

/** Every table in the public schema, with its row count, read inside the given (already open) transaction. */
export async function countTables(client: pg.Client): Promise<TableCounts> {
  const tables = await client.query<{ table_name: string }>("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name");
  const counts: TableCounts = {};
  for (const { table_name } of tables.rows) {
    const result = await client.query<{ n: string }>(`SELECT count(*) AS n FROM public.${quote(table_name)}`);
    counts[table_name] = Number(result.rows[0].n);
  }
  return counts;
}

const sha256 = (file: string) =>
  new Promise<string>((resolve, reject) => {
    const hash = createHash("sha256");
    createReadStream(file).on("data", (chunk) => hash.update(chunk)).on("error", reject).on("end", () => resolve(hash.digest("hex")));
  });

const sidecarOf = (file: string) => `${file}.json`;
const sum = (counts: TableCounts) => Object.values(counts).reduce((total, n) => total + n, 0);

export async function runBackup(options: BackupOptions = {}): Promise<BackupResult> {
  const log = options.log ?? (() => undefined);
  const now = options.now ?? (() => new Date());
  const databaseUrl = options.databaseUrl ?? process.env.DATABASE_URL;
  if (!databaseUrl) return { ok: false, step: "setup", message: "DATABASE_URL is not set, so there is no database to back up." };
  const connection = parseUrl(databaseUrl);
  const dir = options.dir ?? defaultBackupDir();
  const policy = options.policy ?? policyFromEnv(process.env);
  mkdirSync(dir, { recursive: true });

  const started = now();
  const name = backupName(started);
  const file = path.join(dir, name);
  const partial = `${file}.partial`;
  const scratch = `d2c_verify_${started.getTime()}`;
  const maintenance = clientFor(connection, "postgres");
  const live = clientFor(connection);
  let scratchMade = false;
  let step = "snapshot";
  try {
    await live.connect();
    await live.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const snapshot = (await live.query<{ id: string }>("SELECT pg_export_snapshot() AS id")).rows[0].id;
    const liveCounts = await countTables(live);
    log(`counted ${Object.keys(liveCounts).length} tables, ${sum(liveCounts)} rows`);

    step = "copy";
    const dump = await run(tool("pg_dump"), [...base(connection), "-Fc", `--snapshot=${snapshot}`, "-f", partial, connection.database], connection);
    await live.query("COMMIT");
    if (dump.code !== 0) throw new Error(`pg_dump failed: ${dump.output.trim().slice(0, 400)}`);
    const size = statSync(partial).size;
    if (size === 0) throw new Error("pg_dump wrote an empty file.");
    log(`copied ${size} bytes`);

    step = "verify";
    await maintenance.connect();
    await maintenance.query(`CREATE DATABASE ${quote(scratch)}`);
    scratchMade = true;
    const restored = await run(tool("pg_restore"), [...base(connection), "--no-owner", "--no-privileges", "-d", scratch, partial], connection);
    // pg_restore exits non-zero on warnings too; what decides is whether the data came back, which the counts below prove.
    const checker = clientFor(connection, scratch);
    await checker.connect();
    let restoredCounts: TableCounts;
    try {
      await checker.query("BEGIN READ ONLY");
      restoredCounts = await countTables(checker);
      await checker.query("COMMIT");
    } finally {
      await checker.end();
    }
    const problems = compareCounts(liveCounts, restoredCounts);
    if (restored.code !== 0 && problems.length === 0) log(`pg_restore reported warnings: ${restored.output.trim().slice(0, 200)}`);
    const verified = problems.length === 0;

    step = "save";
    renameSync(partial, file);
    const record: BackupRecord = {
      name,
      createdAt: started.toISOString(),
      sizeBytes: size,
      sha256: await sha256(file),
      database: connection.database,
      tables: Object.keys(liveCounts).length,
      rows: sum(liveCounts),
      verified,
      verifiedAt: verified ? now().toISOString() : null,
      problems: problems.slice(0, 10),
    };
    writeFileSync(sidecarOf(file), JSON.stringify(record, null, 2));
    log(verified ? "verified: the copy restored with every table's rows matching" : `NOT verified: ${problems[0]}`);

    const removed = verified ? prune(dir, policy) : [];
    return verified ? { ok: true, record, removed } : { ok: false, step: "verify", message: `The copy was made but did not restore exactly: ${problems[0]}` };
  } catch (error) {
    try {
      await live.query("ROLLBACK");
    } catch {
      // the connection may already be gone
    }
    rmSync(partial, { force: true });
    return { ok: false, step, message: error instanceof Error ? error.message : String(error) };
  } finally {
    if (scratchMade) await maintenance.query(`DROP DATABASE IF EXISTS ${quote(scratch)} WITH (FORCE)`).catch(() => undefined);
    await maintenance.end().catch(() => undefined);
    await live.end().catch(() => undefined);
  }
}

// ── What is in the folder ──────────────────────────────────────────────────────────────────────

/** The backups in a folder, newest first, with what each one's result says. A file with no result beside it counts as unverified. */
export function listBackups(dir: string = defaultBackupDir()): BackupRecord[] {
  if (!existsSync(dir)) return [];
  const records: BackupRecord[] = [];
  for (const name of readdirSync(dir)) {
    const created = parseBackupName(name);
    if (!created) continue;
    const file = path.join(dir, name);
    let record: BackupRecord | null = null;
    try {
      record = JSON.parse(readFileSync(sidecarOf(file), "utf8")) as BackupRecord;
    } catch {
      record = null;
    }
    records.push(
      record ?? { name, createdAt: created.toISOString(), sizeBytes: statSync(file).size, sha256: "", database: "", tables: 0, rows: 0, verified: false, verifiedAt: null, problems: ["No result was saved for this copy, so it is not known to restore."] },
    );
  }
  return records.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** When the last backup that was proven restorable was made, or null. */
export function lastVerifiedAt(dir: string = defaultBackupDir()): Date | null {
  const last = listBackups(dir).find((record) => record.verified);
  return last ? new Date(last.createdAt) : null;
}

/** Removes verified copies beyond the retention policy, with their result files. Unverified copies and every other file are left alone. */
export function prune(dir: string, policy: BackupPolicy): string[] {
  const verified = listBackups(dir).filter((record) => record.verified);
  const keep = selectToKeep(verified.map((record) => ({ name: record.name, createdAt: new Date(record.createdAt) })), policy);
  const removed: string[] = [];
  for (const record of verified) {
    if (keep.has(record.name)) continue;
    rmSync(path.join(dir, record.name), { force: true });
    rmSync(sidecarOf(path.join(dir, record.name)), { force: true });
    removed.push(record.name);
  }
  return removed;
}

/** Whether the worker should make a backup now. */
export function isBackupDue(now: Date = new Date(), dir: string = defaultBackupDir(), policy: BackupPolicy = policyFromEnv(process.env)): boolean {
  if (!backupDue(lastVerifiedAt(dir), now, policy.everyHours)) return false;
  // After a failed attempt, wait an hour before trying again, so a broken setup isn't retried every 15 minutes all day.
  const last = readLastAttempt(dir);
  return !(last && !last.ok && now.getTime() - new Date(last.at).getTime() < 3_600_000);
}

// ── Restoring ──────────────────────────────────────────────────────────────────────────────────

export type RestoreResult = { ok: true; database: string; tables: number; rows: number; keptOldAs: string | null } | { ok: false; message: string };

/**
 * Restores a backup into a database that does not exist yet and counts what came back. With `replaceLive`, the live database is first renamed (kept, never
 * dropped) and the restored copy takes its name: it refuses while anything else is connected, which is why the app has to be stopped first.
 */
export async function restoreBackup(file: string, options: { databaseUrl?: string; into?: string; replaceLive?: boolean; now?: () => Date } = {}): Promise<RestoreResult> {
  const databaseUrl = options.databaseUrl ?? process.env.DATABASE_URL;
  if (!databaseUrl) return { ok: false, message: "DATABASE_URL is not set." };
  if (!existsSync(file)) return { ok: false, message: `There is no file at ${file}.` };
  const connection = parseUrl(databaseUrl);
  const stamp = (options.now ?? (() => new Date()))().getTime();
  const target = options.replaceLive ? connection.database : (options.into ?? "").trim();
  if (!target) return { ok: false, message: "Say which database to restore into (--into <name>), or --replace-live." };
  const maintenance = clientFor(connection, "postgres");
  let keptOldAs: string | null = null;
  try {
    await maintenance.connect();
    const exists = (await maintenance.query("SELECT 1 FROM pg_database WHERE datname = $1", [target])).rowCount === 1;
    if (exists && !options.replaceLive) return { ok: false, message: `The database "${target}" already exists, and a restore never writes over one. Choose a new name, or use --replace-live (it keeps the old one).` };
    if (exists && options.replaceLive) {
      const others = await maintenance.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()", [target]);
      if (others.rows[0].n > 0) return { ok: false, message: `${others.rows[0].n} other connection(s) are using "${target}". Stop the app first (npm run app:stop -- --keep-db), then try again.` };
      keptOldAs = `${target}_before_restore_${stamp}`;
      await maintenance.query(`ALTER DATABASE ${quote(target)} RENAME TO ${quote(keptOldAs)}`);
    }
    // If anything goes wrong after the live database was renamed, the rename is undone, so a failed restore never leaves the app without its database.
    const undo = async () => {
      if (!keptOldAs) return;
      await maintenance.query(`DROP DATABASE IF EXISTS ${quote(target)} WITH (FORCE)`).catch(() => undefined);
      await maintenance.query(`ALTER DATABASE ${quote(keptOldAs)} RENAME TO ${quote(target)}`).catch(() => undefined);
    };
    try {
      await maintenance.query(`CREATE DATABASE ${quote(target)}`);
      const restored = await run(tool("pg_restore"), [...base(connection), "--no-owner", "--no-privileges", "-d", target, file], connection);
      const checker = clientFor(connection, target);
      await checker.connect();
      try {
        const counts = await countTables(checker);
        if (Object.keys(counts).length === 0) {
          await checker.end();
          await undo();
          // A new, empty database is no use to anyone: it is removed (when an old one was renamed, undo() already put things back).
          if (!keptOldAs) await maintenance.query(`DROP DATABASE IF EXISTS ${quote(target)} WITH (FORCE)`).catch(() => undefined);
          return { ok: false, message: `Nothing was restored${keptOldAs ? " (the database is back as it was)" : ""}: ${restored.output.trim().slice(0, 300)}` };
        }
        return { ok: true, database: target, tables: Object.keys(counts).length, rows: sum(counts), keptOldAs };
      } finally {
        await checker.end().catch(() => undefined);
      }
    } catch (error) {
      await undo();
      throw error;
    }
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  } finally {
    await maintenance.end().catch(() => undefined);
  }
}

// ── The last attempt, for the screen and the logs ──────────────────────────────────────────────

export type Attempt = { at: string; ok: boolean; message: string };
const attemptFile = (dir: string) => path.join(dir, "last-attempt.json");

export function readLastAttempt(dir: string = defaultBackupDir()): Attempt | null {
  try {
    return JSON.parse(readFileSync(attemptFile(dir), "utf8")) as Attempt;
  } catch {
    return null;
  }
}

/** Runs a backup and keeps what happened (good or bad) where the Backups screen can show it. This is what the worker, the script and the screen's button call. */
export async function backupNow(options: BackupOptions = {}): Promise<BackupResult> {
  const dir = options.dir ?? defaultBackupDir();
  const now = options.now ?? (() => new Date());
  const result = await runBackup({ ...options, dir });
  mkdirSync(dir, { recursive: true });
  const attempt: Attempt = result.ok
    ? { at: now().toISOString(), ok: true, message: `Backed up and verified: ${result.record.tables} tables, ${result.record.rows} rows, ${Math.round(result.record.sizeBytes / 1024)} KB.` }
    : { at: now().toISOString(), ok: false, message: `Failed at "${result.step}": ${result.message}`.slice(0, 500) };
  writeFileSync(attemptFile(dir), JSON.stringify(attempt, null, 2));
  return result;
}
