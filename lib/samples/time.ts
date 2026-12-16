// Calendar arithmetic for sample data in India Standard Time (UTC+5:30, no daylight saving).

const IST_MS = 330 * 60_000;

export const istDay = (instant: Date): string => new Date(instant.getTime() + IST_MS).toISOString().slice(0, 10);

/** The instant at the given clock time (in India) on an ISO day. */
export function istInstant(day: string, hour = 0, minute = 0, second = 0): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, hour, minute, second) - IST_MS);
}

export function addDays(day: string, days: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** 0 = Sunday. */
export function weekday(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** "2026-09-01 14:23:45 +0530", the way Shopify prints a timestamp. */
export function shopifyStamp(instant: Date): string {
  const local = new Date(instant.getTime() + IST_MS).toISOString();
  return `${local.slice(0, 10)} ${local.slice(11, 19)} +0530`;
}

export const money = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;
export const fixed2 = (value: number): string => money(value).toFixed(2);
