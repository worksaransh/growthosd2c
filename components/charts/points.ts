// Chart points from a daily series, with "no data" kept apart from zero. The daily queries fill every day of the range (days with no rows as zero) so a
// chart has no holes; that is right for a day a file covers and wrong for a day no file covers, where nothing is known. These mask the second kind.
import type { ImportCoverage } from "@/lib/metrics/coverage";
import type { Point } from "./LineChart";

/** True when an imported file covers this day: inside the imported dates and not in a gap between files. */
export function isCoveredDay(day: string, coverage: ImportCoverage): boolean {
  if (!coverage || day < coverage.from || day > coverage.to) return false;
  return !coverage.gaps.some((gap) => gap.from <= day && day <= gap.to);
}

/** One point per day: the value where a file covers the day, null (no data) where none does. */
export function coveredPoints<T extends { day: string }>(days: readonly T[], coverage: ImportCoverage, value: (day: T) => number): Point[] {
  return days.map((day) => ({ x: day.day, y: isCoveredDay(day.day, coverage) ? value(day) : null }));
}

/**
 * The previous period's points laid along this period's days, by position (day 1 of each, day 2 of each, ...). Each is masked by whether a file covers
 * the day it really is, so a previous period that was never imported is no line at all, not a flat zero line.
 */
export function coveredCompare<T extends { day: string }>(previous: readonly T[], current: readonly Point[], coverage: ImportCoverage, value: (day: T) => number): Point[] {
  return previous.slice(0, current.length).map((day, index) => ({ x: current[index].x, y: isCoveredDay(day.day, coverage) ? value(day) : null }));
}

