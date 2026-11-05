import { addDays, type DateRange } from "@/lib/date-range";
import { instantOf } from "@/lib/imports/date-time";

/** A date range as the instants it spans in the business's timezone: `start` inclusive, `end` exclusive. */
export type Window = { start: Date; end: Date };

export function windowOf(range: DateRange, timeZone: string): Window {
  return { start: instantOf({ date: range.from }, timeZone), end: instantOf({ date: addDays(range.to, 1) }, timeZone) };
}

/** Every calendar day in the range, as ISO dates. */
export function eachDay(range: DateRange): string[] {
  const days: string[] = [];
  for (let day = range.from; day <= range.to; day = addDays(day, 1)) days.push(day);
  return days;
}
