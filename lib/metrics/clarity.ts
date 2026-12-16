// What Clarity reported, read back out of the rows kept as received (lib/clarity/store.ts). Traffic's field names are documented by Microsoft; for the
// behavior metrics (dead clicks, rage clicks and so on) the count is taken from the first of a few field names Clarity uses, and left out when none is there.
import { db } from "@/lib/db";
import type { DateRange } from "@/lib/date-range";

const bounds = (range: DateRange) => ({ gte: new Date(`${range.from}T00:00:00Z`), lte: new Date(`${range.to}T00:00:00Z`) });
const num = (value: unknown): number | null => {
  const n = typeof value === "string" || typeof value === "number" ? Number(value) : NaN;
  return Number.isFinite(n) ? n : null;
};
const field = (data: unknown, names: readonly string[]): number | null => {
  if (data === null || typeof data !== "object") return null;
  for (const name of names) {
    const found = num((data as Record<string, unknown>)[name]);
    if (found !== null) return found;
  }
  return null;
};

/** Counts of sessions that had the signal; the names are those Clarity's responses use, tried in order. */
export const COUNT_FIELDS = ["sessionsCount", "subTotal"] as const;

export type ClarityDay = { day: string; sessions: number; botSessions: number };

/** Sessions per day from the by-device Traffic rows (devices partition sessions, so they add up). */
export async function clarityTrafficByDay(businessId: string, range: DateRange): Promise<ClarityDay[]> {
  const rows = await db.clarityInsight.findMany({ where: { businessId, breakdown: "device", metric: "Traffic", day: bounds(range) }, select: { day: true, data: true }, orderBy: { day: "asc" } });
  const byDay = new Map<string, ClarityDay>();
  for (const row of rows) {
    const key = row.day.toISOString().slice(0, 10);
    const entry = byDay.get(key) ?? { day: key, sessions: 0, botSessions: 0 };
    entry.sessions += field(row.data, ["totalSessionCount"]) ?? 0;
    entry.botSessions += field(row.data, ["totalBotSessionCount"]) ?? 0;
    byDay.set(key, entry);
  }
  return [...byDay.values()];
}

export type PageSignal = { url: string; counts: Record<string, number> };

/** Pages with the most sessions showing each behavior signal, added over the period. Only metrics for which a count was found are included. */
export async function clarityPageSignals(businessId: string, range: DateRange, metrics: readonly string[], limit = 15): Promise<{ pages: PageSignal[]; found: string[] }> {
  const rows = await db.clarityInsight.findMany({ where: { businessId, breakdown: "url", metric: { in: [...metrics] }, day: bounds(range) }, select: { metric: true, dimension: true, data: true } });
  const pages = new Map<string, Record<string, number>>();
  const found = new Set<string>();
  for (const row of rows) {
    const count = field(row.data, COUNT_FIELDS);
    if (count === null || row.dimension === "") continue;
    found.add(row.metric);
    const entry = pages.get(row.dimension) ?? {};
    entry[row.metric] = (entry[row.metric] ?? 0) + count;
    pages.set(row.dimension, entry);
  }
  const total = (c: Record<string, number>) => Object.values(c).reduce((a, b) => a + b, 0);
  return { pages: [...pages].map(([url, counts]) => ({ url, counts })).sort((a, b) => total(b.counts) - total(a.counts) || a.url.localeCompare(b.url)).slice(0, limit), found: [...found] };
}

export async function hasClarity(businessId: string): Promise<boolean> {
  return (await db.clarityInsight.count({ where: { businessId }, take: 1 })) > 0;
}

export type ClaritySnapshot = {
  day: string;
  window: string;
  sessions: number;
  botSessions: number;
  pagesPerSession: number;
  scrollDepthPct: number;
  activeTimeSec: number;
  uniqueUsers: number;
  newUserSessionsPct: number;
  signals: Record<string, { pct: number; sessions: number }>;
  events: Record<string, number>;
  referrers: Record<string, number>;
  browsers: Record<string, number>;
  topPages: Record<string, number>;
  performance: { score: number; lcpSec: number; inpMs: number; cls: number; goodPct: number; needsWorkPct: number; poorPct: number };
  jsErrors: { total: number; top: string };
};

/** The newest 30-day summary read from Clarity's own dashboard (see scripts/import-clarity-snapshot.ts), or null. Kept apart from the daily reads. */
export async function claritySnapshot(businessId: string): Promise<ClaritySnapshot | null> {
  const row = await db.clarityInsight.findFirst({ where: { businessId, breakdown: "snapshot_30d" }, orderBy: { day: "desc" }, select: { data: true, day: true } });
  if (!row || row.data === null || typeof row.data !== "object") return null;
  return { ...(row.data as unknown as ClaritySnapshot), day: row.day.toISOString().slice(0, 10) };
}
