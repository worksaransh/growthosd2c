// How often the database is backed up and how many copies are kept. Pure, so it is tested without a database or a clock.
//
// Defaults: a backup every 24 hours (checked every 15 minutes by the worker while the app runs), keeping the newest backup of each of the last 7 days that have
// one, of each of the last 4 weeks and of each of the last 6 months. Change them with D2C_BACKUP_EVERY_HOURS, D2C_BACKUP_KEEP_DAILY, D2C_BACKUP_KEEP_WEEKLY and
// D2C_BACKUP_KEEP_MONTHLY in .env. Only files this program made (auto-<date>.dump) are ever removed: the copies the launcher makes before an update, and anything
// else in the folder, are left alone.

export type BackupPolicy = { everyHours: number; keepDaily: number; keepWeekly: number; keepMonthly: number };
export const DEFAULT_POLICY: BackupPolicy = { everyHours: 24, keepDaily: 7, keepWeekly: 4, keepMonthly: 6 };

const wholeNumber = (value: string | undefined, fallback: number, min: number, max: number): number => {
  const parsed = Number(value);
  return value !== undefined && value.trim() !== "" && Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
};

export function policyFromEnv(env: Record<string, string | undefined>): BackupPolicy {
  return {
    everyHours: wholeNumber(env.D2C_BACKUP_EVERY_HOURS, DEFAULT_POLICY.everyHours, 1, 24 * 30),
    keepDaily: wholeNumber(env.D2C_BACKUP_KEEP_DAILY, DEFAULT_POLICY.keepDaily, 1, 365),
    keepWeekly: wholeNumber(env.D2C_BACKUP_KEEP_WEEKLY, DEFAULT_POLICY.keepWeekly, 0, 520),
    keepMonthly: wholeNumber(env.D2C_BACKUP_KEEP_MONTHLY, DEFAULT_POLICY.keepMonthly, 0, 240),
  };
}

const two = (value: number) => String(value).padStart(2, "0");

/** auto-2026-11-14-1030.dump, in the computer's own time (the same way the launcher names its copies). */
export const backupName = (date: Date): string => `auto-${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}-${two(date.getHours())}${two(date.getMinutes())}.dump`;

/** When a file called auto-YYYY-MM-DD-HHMM.dump was made, or null for any other name. */
export function parseBackupName(name: string): Date | null {
  const match = /^auto-(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})\.dump$/.exec(name);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day, hour, minute);
  return Number.isNaN(date.getTime()) || date.getMonth() !== month - 1 ? null : date;
}

/** Whether it is time for the next backup: none has been made, or the last verified one is at least `everyHours` old. */
export function backupDue(lastVerifiedAt: Date | null, now: Date, everyHours: number): boolean {
  return lastVerifiedAt === null || now.getTime() - lastVerifiedAt.getTime() >= everyHours * 3_600_000;
}

export type BackupFile = { name: string; createdAt: Date };

const dayKey = (date: Date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
const monthKey = (date: Date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}`;
/** The Monday of the date's week, as a day key. */
function weekKey(date: Date): string {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - ((date.getDay() + 6) % 7));
  return dayKey(monday);
}

/**
 * Which backups to keep: the newest one of each of the last `keepDaily` days that have one, of each of the last `keepWeekly` weeks that have one and of each
 * of the last `keepMonthly` months that have one. The newest backup is always kept. Everything else is for removal.
 */
export function selectToKeep(files: readonly BackupFile[], policy: BackupPolicy): Set<string> {
  const newestFirst = [...files].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.name.localeCompare(a.name));
  const keep = new Set<string>();
  if (newestFirst.length > 0) keep.add(newestFirst[0].name);
  const pick = (key: (date: Date) => string, count: number) => {
    const seen = new Set<string>();
    for (const file of newestFirst) {
      const slot = key(file.createdAt);
      if (seen.has(slot)) continue;
      if (seen.size >= count) break;
      seen.add(slot);
      keep.add(file.name);
    }
  };
  pick(dayKey, policy.keepDaily);
  pick(weekKey, policy.keepWeekly);
  pick(monthKey, policy.keepMonthly);
  return keep;
}

export type TableCounts = Record<string, number>;

/** What differs between the live database's tables and the restored copy's: a missing table, a table that is there but extra, or a different row count. Empty means identical. */
export function compareCounts(live: TableCounts, restored: TableCounts): string[] {
  const problems: string[] = [];
  for (const table of Object.keys(live).sort()) {
    if (!(table in restored)) problems.push(`table ${table} is missing from the restored copy`);
    else if (restored[table] !== live[table]) problems.push(`table ${table} has ${restored[table]} rows in the copy but ${live[table]} in the database`);
  }
  for (const table of Object.keys(restored).sort()) if (!(table in live)) problems.push(`table ${table} is in the restored copy but not in the database`);
  return problems;
}
