// How current each source's data is, for the Overview's Data Health panel. Pure. "Up to" is the last day the imported data covers; how old that is, in days,
// decides the state. The thresholds are the same for every source: up to 2 days is Fresh, up to 7 is Getting old, more is Old. A source with nothing imported
// is No data, never "fresh by default".
import { daysBetween } from "@/lib/date-range";

export type FreshnessState = "fresh" | "aging" | "old" | "none";
export type Freshness = { state: FreshnessState; upTo: string | null; daysOld: number | null };

export const FRESH_DAYS = 2;
export const AGING_DAYS = 7;

export function freshness(upTo: string | null, today: string): Freshness {
  if (upTo === null) return { state: "none", upTo: null, daysOld: null };
  const daysOld = Math.max(0, daysBetween(upTo, today));
  return { state: daysOld <= FRESH_DAYS ? "fresh" : daysOld <= AGING_DAYS ? "aging" : "old", upTo, daysOld };
}
