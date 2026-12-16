// Backups against a real database: a copy is taken, restored into a scratch database and compared table by table; retention removes only what it should;
// a restore never writes over a database, and a failed one leaves nothing behind. Runs on the tests' own throwaway database.
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { backupName } from "./policy";
import { countTables, isBackupDue, lastVerifiedAt, listBackups, parseUrl, restoreBackup, runBackup } from "./run";

const URL = process.env.DATABASE_URL!;
const connection = parseUrl(URL);

async function adminQuery<T extends pg.QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
  const client = new pg.Client({ host: connection.host, port: Number(connection.port), user: connection.user, password: connection.password, database: "postgres" });
  await client.connect();
  try {
    return (await client.query<T>(sql, params)).rows;
  } finally {
    await client.end();
  }
}
const databases = async (like: string) => (await adminQuery<{ datname: string }>("SELECT datname FROM pg_database WHERE datname LIKE $1", [like])).map((row) => row.datname);

describe("backups, against the database", () => {
  let tenant: Tenant;
  let dir: string;
  const dropped: string[] = [];

  beforeAll(async () => {
    tenant = await createTenant("backup");
    dir = mkdtempSync(path.join(tmpdir(), "d2c-backup-test-"));
  });
  afterAll(async () => {
    for (const name of dropped) await adminQuery(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await tenant?.dispose();
    rmSync(dir, { recursive: true, force: true });
  });

  it("copies the database, restores the copy into a scratch database, matches every table, and cleans up", async () => {
    const result = await runBackup({ databaseUrl: URL, dir });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { record } = result;
    expect(record).toMatchObject({ verified: true, problems: [], database: connection.database });
    expect(record.sizeBytes).toBeGreaterThan(1000);
    expect(record.tables).toBeGreaterThan(30);
    expect(record.rows).toBeGreaterThan(0);
    expect(record.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(existsSync(path.join(dir, record.name))).toBe(true);
    expect(existsSync(path.join(dir, `${record.name}.json`))).toBe(true);
    expect(readdirSync(dir).filter((name) => name.endsWith(".partial"))).toEqual([]);
    expect(await databases("d2c_verify_%")).toEqual([]); // the scratch database is gone
  });

  it("lists what was made, knows when the next one is due, and is not due straight after", async () => {
    const [latest] = listBackups(dir);
    expect(latest.verified).toBe(true);
    const last = lastVerifiedAt(dir)!;
    expect(last.toISOString()).toBe(latest.createdAt);
    expect(isBackupDue(new Date(last.getTime() + 60_000), dir)).toBe(false);
    expect(isBackupDue(new Date(last.getTime() + 25 * 3_600_000), dir)).toBe(true);
    expect(isBackupDue(new Date(), path.join(dir, "nowhere"))).toBe(true); // no backup yet
  });

  it("removes only the copies beyond the retention settings, with their result files, and nothing else", async () => {
    const keepers = mkdtempSync(path.join(tmpdir(), "d2c-backup-retention-"));
    try {
      const policy = { everyHours: 24, keepDaily: 2, keepWeekly: 0, keepMonthly: 0 };
      writeFileSync(path.join(keepers, "d2c_growth-before-updates-2026-11-01-1000.sql"), "a copy made by the launcher");
      writeFileSync(path.join(keepers, "notes.txt"), "mine");
      for (const day of [10, 11, 12]) {
        const result = await runBackup({ databaseUrl: URL, dir: keepers, policy, now: () => new Date(2026, 9, day, 2, 0) });
        expect(result.ok).toBe(true);
      }
      expect(listBackups(keepers).map((record) => record.name)).toEqual([backupName(new Date(2026, 9, 12, 2, 0)), backupName(new Date(2026, 9, 11, 2, 0))]);
      const left = readdirSync(keepers).sort();
      expect(left).toContain("d2c_growth-before-updates-2026-11-01-1000.sql");
      expect(left).toContain("notes.txt");
      expect(left.filter((name) => name.startsWith("auto-"))).toHaveLength(4); // two copies and their two result files
    } finally {
      rmSync(keepers, { recursive: true, force: true });
    }
  });

  it("restores a copy into a new database with the same tables and rows, and never writes over an existing one", async () => {
    const [latest] = listBackups(dir);
    const into = `d2c_restore_test_${Date.now()}`;
    dropped.push(into);
    const live = new pg.Client({ connectionString: URL });
    await live.connect();
    const liveCounts = await countTables(live);
    await live.end();

    const restored = await restoreBackup(path.join(dir, latest.name), { databaseUrl: URL, into });
    expect(restored).toMatchObject({ ok: true, database: into, tables: Object.keys(liveCounts).length, keptOldAs: null });

    const again = await restoreBackup(path.join(dir, latest.name), { databaseUrl: URL, into });
    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.message).toMatch(/already exists, and a restore never writes over one/);
    expect(await databases(into)).toEqual([into]);
  });

  it("can put a copy in place of a live database: refuses while the app is connected, then keeps the old one, renamed, and undoes the rename if the copy is bad", async () => {
    const [latest] = listBackups(dir);
    const live = `d2c_swap_live_${Date.now()}`;
    dropped.push(live);
    expect((await restoreBackup(path.join(dir, latest.name), { databaseUrl: URL, into: live })).ok).toBe(true);
    const liveUrl = URL.replace(/\/[^/?]+(\?|$)/, `/${live}$1`);

    // Something that is only in the "live" database, so the swap can be seen: a table the copy doesn't have.
    const client = new pg.Client({ connectionString: liveUrl });
    await client.connect();
    await client.query("CREATE TABLE only_in_live_database (n int)");

    // Connected: refused, nothing renamed.
    const busy = await restoreBackup(path.join(dir, latest.name), { databaseUrl: liveUrl, replaceLive: true });
    expect(busy.ok).toBe(false);
    if (!busy.ok) expect(busy.message).toMatch(/other connection\(s\) are using/);
    expect(await databases(`${live}_before_restore_%`)).toEqual([]);
    await client.end();

    // A bad copy: the rename is undone, the live database is back as it was.
    const junk = path.join(dir, "junk-swap.dump");
    writeFileSync(junk, "this is not a backup");
    const bad = await restoreBackup(junk, { databaseUrl: liveUrl, replaceLive: true });
    expect(bad.ok).toBe(false);
    expect(await databases(live)).toEqual([live]);
    expect(await databases(`${live}_before_restore_%`)).toEqual([]);
    const still = new pg.Client({ connectionString: liveUrl });
    await still.connect();
    expect((await still.query("SELECT to_regclass('public.only_in_live_database') AS t")).rows[0].t).toBe("only_in_live_database");
    await still.end();

    // A good copy: the restored database takes the name, and the old one is kept under a new name.
    const swapped = await restoreBackup(path.join(dir, latest.name), { databaseUrl: liveUrl, replaceLive: true });
    expect(swapped.ok).toBe(true);
    if (!swapped.ok) return;
    expect(swapped.keptOldAs).toMatch(new RegExp(`^${live}_before_restore_[0-9]+$`));
    dropped.push(swapped.keptOldAs!);
    const restored = new pg.Client({ connectionString: liveUrl });
    await restored.connect();
    expect((await restored.query("SELECT to_regclass('public.only_in_live_database') AS t")).rows[0].t).toBeNull(); // the copy doesn't have it
    await restored.end();
    const kept = new pg.Client({ connectionString: liveUrl.replace(/\/[^/?]+(\?|$)/, `/${swapped.keptOldAs}$1`) });
    await kept.connect();
    expect((await kept.query("SELECT to_regclass('public.only_in_live_database') AS t")).rows[0].t).toBe("only_in_live_database");
    await kept.end();
  });

  it("says why when a restore can't happen, and leaves no empty database behind", async () => {
    const into = `d2c_restore_junk_${Date.now()}`;
    dropped.push(into);
    const junk = path.join(dir, "junk.dump");
    writeFileSync(junk, "this is not a backup");
    const result = await restoreBackup(junk, { databaseUrl: URL, into });
    expect(result.ok).toBe(false);
    expect(await databases(into)).toEqual([]);
    expect((await restoreBackup(path.join(dir, "missing.dump"), { databaseUrl: URL, into })).ok).toBe(false);
    expect((await restoreBackup(junk, { databaseUrl: URL })).ok).toBe(false); // no target named
  });

  it("reports a failed backup with the step that failed, and keeps no partial file", async () => {
    const broken = await runBackup({ databaseUrl: URL.replace(/\/[^/?]+(\?|$)/, "/no_such_database_here$1"), dir: path.join(dir, "failed") });
    expect(broken.ok).toBe(false);
    if (!broken.ok) expect(broken.step).toBeTruthy();
    expect(existsSync(path.join(dir, "failed")) ? readdirSync(path.join(dir, "failed")) : []).toEqual([]);
    expect(await databases("d2c_verify_%")).toEqual([]);
  });
});
