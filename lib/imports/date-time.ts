import { todayInTimezone } from "@/lib/date-range";
import type { DateOrder, ParsedDate } from "./types";

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6,
  jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10,
  nov: 11, november: 11, dec: 12, december: 12,
};

// Optional time of day (24h, or 12h with AM/PM) and optional UTC offset, shared by every date shape.
const TAIL = String.raw`(?:[T\s]+(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,]\d+)?)?\s*(AM|PM)?)?\s*(Z|UTC|GMT|IST|[+-]\d{2}:?\d{2})?`;

const ISO = new RegExp(String.raw`^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})${TAIL}$`, "i");
const NUMERIC = new RegExp(String.raw`^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})${TAIL}$`, "i");
const DAY_MONTH_NAME = new RegExp(String.raw`^(\d{1,2})[\s\-/]([A-Za-z]{3,9})\.?[\s\-/,]+(\d{4}|\d{2})${TAIL}$`, "i");
const MONTH_NAME_DAY = new RegExp(String.raw`^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})${TAIL}$`, "i");

type Fields = { y: number; m: number; d: number; hh: number; mm: number; ss: number };

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

function fullYear(text: string): number {
  const value = Number(text);
  if (text.length === 4) return value;
  return value < 70 ? 2000 + value : 1900 + value;
}

function offsetMinutes(token: string | undefined): number | null {
  if (!token) return null;
  const upper = token.toUpperCase();
  if (upper === "Z" || upper === "UTC" || upper === "GMT") return 0;
  if (upper === "IST") return 330;
  const match = /^([+-])(\d{2}):?(\d{2})$/.exec(token);
  if (!match) return null;
  return (match[1] === "-" ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3]));
}

type Parsed = { fields: Fields; hasTime: boolean; offset: number | null };

function build(y: number, m: number, d: number, tail: (string | undefined)[]): Parsed | null {
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null;

  const [hourText, minuteText, secondText, meridiem, offsetText] = tail;
  const hasTime = hourText !== undefined;
  let hh = hasTime ? Number(hourText) : 0;
  const mm = hasTime ? Number(minuteText) : 0;
  const ss = secondText ? Number(secondText) : 0;

  if (hasTime) {
    if (meridiem) {
      if (hh < 1 || hh > 12) return null;
      hh = (hh % 12) + (meridiem.toUpperCase() === "PM" ? 12 : 0);
    }
    if (hh > 23 || mm > 59 || ss > 59) return null;
  }

  return { fields: { y, m, d, hh, mm, ss }, hasTime, offset: offsetMinutes(offsetText) };
}

// UTC offset (in minutes) that `timeZone` has at the given instant.
function zoneOffsetAt(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(new Date(utcMs));
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const asIfUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return Math.round((asIfUtc - Math.floor(utcMs / 1000) * 1000) / 60000);
}

/** The instant at which a wall-clock time occurs in the given timezone. */
export function zonedToUtc(f: Fields, timeZone: string): Date {
  const naive = Date.UTC(f.y, f.m - 1, f.d, f.hh, f.mm, f.ss);
  let utc = naive - zoneOffsetAt(naive, timeZone) * 60000;
  // A second pass settles the answer across a daylight-saving boundary.
  utc = naive - zoneOffsetAt(utc, timeZone) * 60000;
  return new Date(utc);
}

/**
 * Parses a date or date-time cell. `order` decides what 01/09/2026 means (DMY: 1 September, MDY:
 * 9 January); year-first and named-month dates are unambiguous. A date-time with an offset
 * ("... +0530") is an exact instant; without one it is read as wall-clock time in `timeZone`. The
 * returned `date` is always the calendar day in `timeZone`.
 */
export function parseDateTimeCell(raw: string, order: DateOrder, timeZone: string): ParsedDate | null {
  const text = raw.replace(/ /g, " ").trim();
  if (text === "") return null;

  let parsed: Parsed | null = null;
  let match: RegExpExecArray | null;

  if ((match = ISO.exec(text))) {
    parsed = build(Number(match[1]), Number(match[2]), Number(match[3]), match.slice(4, 9));
  } else if ((match = NUMERIC.exec(text))) {
    const first = Number(match[1]);
    const second = Number(match[2]);
    const [day, month] = order === "MDY" ? [second, first] : [first, second];
    parsed = build(fullYear(match[3]), month, day, match.slice(4, 9));
  } else if ((match = DAY_MONTH_NAME.exec(text))) {
    const month = MONTHS[match[2].toLowerCase()];
    if (month) parsed = build(fullYear(match[3]), month, Number(match[1]), match.slice(4, 9));
  } else if ((match = MONTH_NAME_DAY.exec(text))) {
    const month = MONTHS[match[1].toLowerCase()];
    if (month) parsed = build(Number(match[3]), month, Number(match[2]), match.slice(4, 9));
  }

  if (!parsed) return null;
  const { fields, hasTime, offset } = parsed;

  if (!hasTime) return { date: `${pad(fields.y, 4)}-${pad(fields.m)}-${pad(fields.d)}` };

  const instant =
    offset !== null
      ? new Date(Date.UTC(fields.y, fields.m - 1, fields.d, fields.hh, fields.mm, fields.ss) - offset * 60000)
      : zonedToUtc(fields, timeZone);
  return { date: todayInTimezone(timeZone, instant), instant };
}

/** The moment a parsed date refers to: its exact time when it had one, otherwise the start of that day in the business timezone. */
export function instantOf(parsed: ParsedDate, timeZone: string): Date {
  if (parsed.instant) return parsed.instant;
  const [y, m, d] = parsed.date.split("-").map(Number);
  return zonedToUtc({ y, m, d, hh: 0, mm: 0, ss: 0 }, timeZone);
}

/** True when the cell has a time of day, not just a date. */
export function hasTimeOfDay(raw: string): boolean {
  const text = raw.trim();
  return /(?:^|[T\s])\d{1,2}:\d{2}/.test(text);
}
