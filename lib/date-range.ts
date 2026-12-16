// Global date-range / comparison filter logic.
//
// Dates are ISO "YYYY-MM-DD" strings meaning a calendar day in the business timezone. All
// arithmetic goes through UTC so results never depend on the machine's timezone or DST.
// Ranges are inclusive on both ends.

export const RANGE_PRESETS = [
  "today",
  "yesterday",
  "last_7_days",
  "last_30_days",
  "this_month",
  "last_month",
  "this_quarter",
  "last_quarter",
  "year_to_date",
  "custom",
] as const;
export type RangePreset = (typeof RANGE_PRESETS)[number];
export type FixedRangePreset = Exclude<RangePreset, "custom">;

export const COMPARE_PRESETS = ["previous_period", "previous_month", "previous_year", "custom"] as const;
export type ComparePreset = (typeof COMPARE_PRESETS)[number];
export type FixedComparePreset = Exclude<ComparePreset, "custom">;

export const RANGE_LABELS: Record<RangePreset, string> = {
  today: "Today",
  yesterday: "Yesterday",
  last_7_days: "Last 7 days",
  last_30_days: "Last 30 days",
  this_month: "This month",
  last_month: "Last month",
  this_quarter: "This quarter",
  last_quarter: "Last quarter",
  year_to_date: "Year to date",
  custom: "Custom range",
};

export const COMPARE_LABELS: Record<ComparePreset, string> = {
  previous_period: "Previous period",
  previous_month: "Previous month",
  previous_year: "Previous year",
  custom: "Custom period",
};

export type DateRange = { from: string; to: string };

export type RangeFilter = { preset: FixedRangePreset } | { preset: "custom"; range: DateRange };
export type CompareFilter = { preset: FixedComparePreset } | { preset: "custom"; range: DateRange };
export type Filters = { range: RangeFilter; compare: CompareFilter };

export const DEFAULT_FILTERS: Filters = {
  range: { preset: "last_30_days" },
  compare: { preset: "previous_period" },
};

const DAY_MS = 86_400_000;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parseIso(iso: string): { y: number; m: number; d: number } | null {
  const match = ISO_DATE.exec(iso);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const date = new Date(Date.UTC(y, m - 1, d));
  // The round trip rejects impossible dates such as 2026-02-30.
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return { y, m, d };
}

export function isIsoDate(value: string): boolean {
  return parseIso(value) !== null;
}

function toIso(y: number, m: number, d: number): string {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function parts(iso: string) {
  const parsed = parseIso(iso);
  if (!parsed) throw new Error(`Invalid ISO date: ${iso}`);
  return parsed;
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function addDays(iso: string, days: number): string {
  const { y, m, d } = parts(iso);
  const date = new Date(Date.UTC(y, m - 1, d) + days * DAY_MS);
  return toIso(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

export function addMonths(iso: string, months: number): string {
  const { y, m, d } = parts(iso);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (((total % 12) + 12) % 12) + 1;
  return toIso(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

export function startOfMonth(iso: string): string {
  const { y, m } = parts(iso);
  return toIso(y, m, 1);
}

export function endOfMonth(iso: string): string {
  const { y, m } = parts(iso);
  return toIso(y, m, daysInMonth(y, m));
}

function isEndOfMonth(iso: string): boolean {
  return iso === endOfMonth(iso);
}

export function daysBetween(from: string, to: string): number {
  const a = parts(from);
  const b = parts(to);
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / DAY_MS);
}

export function rangeLength(range: DateRange): number {
  return daysBetween(range.from, range.to) + 1;
}

/** Today's calendar date in the given IANA timezone. */
export function todayInTimezone(timeZone: string, now: Date = new Date()): string {
  const formatted = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => formatted.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

// fyStartMonth is the first month (1-12) of the fiscal year; 4 (April) for India.
function fiscalYearStart(iso: string, fyStartMonth: number): string {
  const { y, m } = parts(iso);
  return toIso(m >= fyStartMonth ? y : y - 1, fyStartMonth, 1);
}

function fiscalQuarterStart(iso: string, fyStartMonth: number): string {
  const fyStart = fiscalYearStart(iso, fyStartMonth);
  const { y, m } = parts(iso);
  const fy = parts(fyStart);
  const monthsIntoYear = (y - fy.y) * 12 + (m - fy.m);
  return addMonths(fyStart, Math.floor(monthsIntoYear / 3) * 3);
}

export function resolveRange(preset: FixedRangePreset, today: string, fyStartMonth: number): DateRange {
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const day = addDays(today, -1);
      return { from: day, to: day };
    }
    case "last_7_days":
      return { from: addDays(today, -6), to: today };
    case "last_30_days":
      return { from: addDays(today, -29), to: today };
    case "this_month":
      return { from: startOfMonth(today), to: today };
    case "last_month": {
      const start = addMonths(startOfMonth(today), -1);
      return { from: start, to: endOfMonth(start) };
    }
    case "this_quarter":
      return { from: fiscalQuarterStart(today, fyStartMonth), to: today };
    case "last_quarter": {
      const thisStart = fiscalQuarterStart(today, fyStartMonth);
      return { from: addMonths(thisStart, -3), to: addDays(thisStart, -1) };
    }
    case "year_to_date":
      return { from: fiscalYearStart(today, fyStartMonth), to: today };
  }
}

// When the range ends on the last day of a month, the shifted range does too, so "last month"
// compares against the whole previous month rather than one day short of it.
function shiftMonths(range: DateRange, months: number): DateRange {
  const shiftedTo = addMonths(range.to, months);
  return {
    from: addMonths(range.from, months),
    to: isEndOfMonth(range.to) ? endOfMonth(shiftedTo) : shiftedTo,
  };
}

export function resolveCompare(compare: CompareFilter, range: DateRange): DateRange {
  switch (compare.preset) {
    case "previous_period": {
      const length = rangeLength(range);
      return { from: addDays(range.from, -length), to: addDays(range.from, -1) };
    }
    case "previous_month":
      return shiftMonths(range, -1);
    case "previous_year":
      return shiftMonths(range, -12);
    case "custom":
      return compare.range;
  }
}

export function resolveFilters(
  filters: Filters,
  today: string,
  fyStartMonth: number,
): { range: DateRange; compare: DateRange } {
  const range =
    filters.range.preset === "custom"
      ? filters.range.range
      : resolveRange(filters.range.preset, today, fyStartMonth);
  return { range, compare: resolveCompare(filters.compare, range) };
}

/** The URL params that carry the filter state. */
export const FILTER_KEYS = ["range", "from", "to", "compare", "cfrom", "cto"] as const;

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * The longest custom range, or comparison range, a screen, export or report will work on: five years. Every tile, chart and download reads every
 * order, parcel and payment in the range, so an unbounded range (the date box takes any year from 0100 to 9999) lets one URL make the database
 * scan years of rows and the browser draw millions of points. Nothing the business asks of this app needs more.
 */
export const MAX_RANGE_DAYS = 1830;

function parseCustomRange(from: string | undefined, to: string | undefined): DateRange | null {
  if (!from || !to || !isIsoDate(from) || !isIsoDate(to) || from > to) return null;
  if (rangeLength({ from, to }) > MAX_RANGE_DAYS) return null;
  return { from, to };
}

/**
 * What is wrong with the date filters in these URL params, in words, or null when they are fine. `parseFilters` falls back to the default
 * for a range it can't use; this says why, so a screen can tell the person and a download can refuse instead of quietly giving another period.
 */
export function filtersProblem(params: SearchParams): string | null {
  const check = (label: string, kind: string | undefined, from: string | undefined, to: string | undefined): string | null => {
    if (kind !== "custom") return null;
    if (!from || !to || !isIsoDate(from) || !isIsoDate(to)) return `The ${label} dates aren't valid dates.`;
    if (from > to) return `The ${label} starts after it ends.`;
    if (rangeLength({ from, to }) > MAX_RANGE_DAYS) return `The ${label} is longer than five years (${MAX_RANGE_DAYS.toLocaleString("en-IN")} days), which is the most that can be worked out at once. Pick a shorter one.`;
    return null;
  };
  return check("date range", first(params.range), first(params.from), first(params.to)) ?? check("comparison range", first(params.compare), first(params.cfrom), first(params.cto));
}

/** Parses URL search params into filters. Anything missing or invalid falls back to defaults. */
export function parseFilters(params: SearchParams): Filters {
  const rangeParam = first(params.range);
  let range = DEFAULT_FILTERS.range;
  if (rangeParam === "custom") {
    const custom = parseCustomRange(first(params.from), first(params.to));
    if (custom) range = { preset: "custom", range: custom };
  } else if (rangeParam && (RANGE_PRESETS as readonly string[]).includes(rangeParam)) {
    range = { preset: rangeParam as FixedRangePreset };
  }

  const compareParam = first(params.compare);
  let compare = DEFAULT_FILTERS.compare;
  if (compareParam === "custom") {
    const custom = parseCustomRange(first(params.cfrom), first(params.cto));
    if (custom) compare = { preset: "custom", range: custom };
  } else if (compareParam && (COMPARE_PRESETS as readonly string[]).includes(compareParam)) {
    compare = { preset: compareParam as FixedComparePreset };
  }

  return { range, compare };
}

/** Inverse of parseFilters. Defaults are omitted so the default view has a clean URL. */
export function filtersToSearchParams(filters: Filters): URLSearchParams {
  const search = new URLSearchParams();
  if (filters.range.preset === "custom") {
    search.set("range", "custom");
    search.set("from", filters.range.range.from);
    search.set("to", filters.range.range.to);
  } else if (filters.range.preset !== DEFAULT_FILTERS.range.preset) {
    search.set("range", filters.range.preset);
  }
  if (filters.compare.preset === "custom") {
    search.set("compare", "custom");
    search.set("cfrom", filters.compare.range.from);
    search.set("cto", filters.compare.range.to);
  } else if (filters.compare.preset !== DEFAULT_FILTERS.compare.preset) {
    search.set("compare", filters.compare.preset);
  }
  return search;
}

export function formatDate(iso: string): string {
  const { y, m, d } = parts(iso);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** "12 Sep – 11 Oct 2026", collapsing the year (and month) when both ends share them. */
export function formatRange(range: DateRange): string {
  const from = parts(range.from);
  const to = parts(range.to);
  if (range.from === range.to) return formatDate(range.to);
  if (from.y === to.y && from.m === to.m) return `${from.d}–${to.d} ${MONTHS[to.m - 1]} ${to.y}`;
  if (from.y === to.y) return `${from.d} ${MONTHS[from.m - 1]} – ${to.d} ${MONTHS[to.m - 1]} ${to.y}`;
  return `${formatDate(range.from)} – ${formatDate(range.to)}`;
}

/**
 * What a tile says its change is measured against, to follow the word "vs": "previous month", or, when the comparison
 * was picked by hand, the dates themselves ("1–30 Sep 2026"), which say more than "custom period".
 */
export function comparedWith(preset: ComparePreset, compare: DateRange): string {
  return preset === "custom" ? formatRange(compare) : COMPARE_LABELS[preset].toLowerCase();
}
