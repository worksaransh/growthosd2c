// When a connection is read next. Pure, so it is tested without a clock or a database.

export const MAX_BACKOFF_MINUTES = 360;
const MINUTE = 60_000;

/** After a good sync: the interval from now. */
export const nextAfterSuccess = (now: Date, intervalMinutes: number): Date => new Date(now.getTime() + intervalMinutes * MINUTE);

/**
 * After a failed sync: wait longer each time it fails (the interval, doubled for each failure in a row), but never more than six hours, so a
 * platform that is down or a key that was revoked isn't hammered, and a fixed problem is noticed the same day.
 */
/** Platforms with a small daily allowance (Clarity: 10 requests a day) are not tried again before the next day, however the failure went. */
export const DAILY_QUOTA_SOURCES: readonly string[] = ["clarity"];

export function nextAfterFailure(now: Date, intervalMinutes: number, failures: number, source?: string): Date {
  if (source && DAILY_QUOTA_SOURCES.includes(source)) return new Date(now.getTime() + Math.max(intervalMinutes, 1440) * MINUTE);
  const wait = Math.min(intervalMinutes * 2 ** Math.max(0, failures - 1), MAX_BACKOFF_MINUTES);
  return new Date(now.getTime() + wait * MINUTE);
}

export type DueFacts = { autoSync: boolean; nextRunAt: Date | null; syncRequestedAt: Date | null; runningSince: Date | null };

/** A running sync is never started again; "Sync now" always counts; otherwise only an automatic connection whose time has come. */
export function isDue(facts: DueFacts, now: Date): boolean {
  if (facts.runningSince) return false;
  if (facts.syncRequestedAt) return true;
  return facts.autoSync && facts.nextRunAt !== null && facts.nextRunAt.getTime() <= now.getTime();
}

/** A sync that has "been running" this long was cut off (the worker stopped): it is released so it can run again. */
export const STUCK_AFTER_MINUTES = 45;

export function describeWait(target: Date | null, now: Date): string {
  if (!target) return "not scheduled";
  const minutes = Math.round((target.getTime() - now.getTime()) / MINUTE);
  if (minutes <= 0) return "due now";
  if (minutes < 60) return `in ${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = Math.round(minutes / 60);
  return `in ${hours} hour${hours === 1 ? "" : "s"}`;
}
