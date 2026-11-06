// What the imported files cover, as calendar days. A period is "complete" only when every day of it is covered. The old
// shortcut (the first and last day that has data) called February complete after importing January and March; the gaps
// between files are what it missed. Pure, so it is tested without a database.
import { addDays, type DateRange } from "@/lib/date-range";

export type Span = DateRange;

/** The days data was imported for: where it starts and ends, and the days in between that no file covered. */
export type ImportCoverage = { from: string; to: string; gaps: Span[] } | null;

export type PeriodCoverage = "complete" | "partial" | "none";

/** Spans in date order, joined where they overlap or touch (1–31 Jan and 1–28 Feb are one span). */
export function mergeSpans(spans: readonly Span[]): Span[] {
  const sorted = spans.filter((span) => span.from <= span.to).sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  const merged: Span[] = [];
  for (const span of sorted) {
    const last = merged[merged.length - 1];
    if (last && span.from <= addDays(last.to, 1)) {
      if (span.to > last.to) last.to = span.to;
    } else {
      merged.push({ from: span.from, to: span.to });
    }
  }
  return merged;
}

/** The days between the merged spans that none of them covers. */
export function gapsBetween(spans: readonly Span[]): Span[] {
  const merged = mergeSpans(spans);
  return merged.slice(1).map((span, index) => ({ from: addDays(merged[index].to, 1), to: addDays(span.from, -1) }));
}

/** The gaps that fall inside `from`–`to`, cut to fit it. `spans` null means the files' own dates are unknown: no gap can be shown. */
export function gapsWithin(spans: readonly Span[] | null, from: string, to: string): Span[] {
  if (!spans) return [];
  return gapsBetween(spans)
    .filter((gap) => gap.to >= from && gap.from <= to)
    .map((gap) => ({ from: gap.from < from ? from : gap.from, to: gap.to > to ? to : gap.to }));
}

/**
 * The days covered by every one of these (each of them an import coverage). A blended figure such as MER needs all the
 * ad platforms in use to cover a day, so the result starts at the latest start, ends at the earliest end, and keeps every
 * gap. Null when there is nothing, or when they never overlap.
 */
export function intersectCoverage(all: readonly ImportCoverage[]): ImportCoverage {
  const present = all.filter((item): item is NonNullable<ImportCoverage> => item !== null);
  if (present.length === 0) return null;
  const from = present.reduce((latest, item) => (item.from > latest ? item.from : latest), present[0].from);
  const to = present.reduce((earliest, item) => (item.to < earliest ? item.to : earliest), present[0].to);
  if (from > to) return null;
  const gaps = mergeSpans(
    present
      .flatMap((item) => item.gaps)
      .filter((gap) => gap.to >= from && gap.from <= to)
      .map((gap) => ({ from: gap.from < from ? from : gap.from, to: gap.to > to ? to : gap.to })),
  );
  return { from, to, gaps };
}

/** How much of `range` the coverage spans: all of it, some of it, or none. */
export function rangeCoverage(range: DateRange, coverage: ImportCoverage): PeriodCoverage {
  if (!coverage || range.to < coverage.from || range.from > coverage.to) return "none";
  if (coverage.gaps.some((gap) => gap.from <= range.from && gap.to >= range.to)) return "none";
  const inside = range.from >= coverage.from && range.to <= coverage.to;
  const touchesGap = coverage.gaps.some((gap) => gap.from <= range.to && gap.to >= range.from);
  return inside && !touchesGap ? "complete" : "partial";
}

/** The days of `range` that are covered, for a notice that says which are not. */
export function missingSpans(range: DateRange, coverage: ImportCoverage): Span[] {
  if (!coverage) return [{ ...range }];
  const missing: Span[] = [];
  if (range.from < coverage.from) missing.push({ from: range.from, to: range.to < coverage.from ? range.to : addDays(coverage.from, -1) });
  for (const gap of coverage.gaps) {
    if (gap.to >= range.from && gap.from <= range.to) missing.push({ from: gap.from < range.from ? range.from : gap.from, to: gap.to > range.to ? range.to : gap.to });
  }
  if (range.to > coverage.to) missing.push({ from: range.from > coverage.to ? range.from : addDays(coverage.to, 1), to: range.to });
  return mergeSpans(missing);
}
