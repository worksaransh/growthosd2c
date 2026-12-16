import { describe, expect, it } from "vitest";
import { hasTimeOfDay, parseDateTimeCell, zonedToUtc } from "./date-time";

const IST = "Asia/Kolkata";

describe("parseDateTimeCell: date-only shapes", () => {
  it("reads ISO dates", () => {
    expect(parseDateTimeCell("2026-09-01", "DMY", IST)).toEqual({ date: "2026-09-01" });
    expect(parseDateTimeCell("2026/9/1", "DMY", IST)).toEqual({ date: "2026-09-01" });
  });

  it("uses the order for ambiguous numeric dates", () => {
    expect(parseDateTimeCell("01/09/2026", "DMY", IST)).toEqual({ date: "2026-09-01" });
    expect(parseDateTimeCell("01/09/2026", "MDY", IST)).toEqual({ date: "2026-01-09" });
    expect(parseDateTimeCell("1-9-2026", "DMY", IST)).toEqual({ date: "2026-09-01" });
    expect(parseDateTimeCell("01.09.2026", "DMY", IST)).toEqual({ date: "2026-09-01" });
  });

  it("rejects a day-first date read month-first when it can't be one", () => {
    expect(parseDateTimeCell("13/09/2026", "MDY", IST)).toBeNull();
    expect(parseDateTimeCell("13/09/2026", "DMY", IST)).toEqual({ date: "2026-09-13" });
  });

  it("reads named months in either order", () => {
    expect(parseDateTimeCell("1 Sep 2026", "DMY", IST)).toEqual({ date: "2026-09-01" });
    expect(parseDateTimeCell("01-Sep-2026", "DMY", IST)).toEqual({ date: "2026-09-01" });
    expect(parseDateTimeCell("September 1, 2026", "DMY", IST)).toEqual({ date: "2026-09-01" });
    expect(parseDateTimeCell("Sep 1st, 2026", "DMY", IST)).toEqual({ date: "2026-09-01" });
  });

  it("expands two-digit years around 1970", () => {
    expect(parseDateTimeCell("01/09/26", "DMY", IST)).toEqual({ date: "2026-09-01" });
    expect(parseDateTimeCell("01/09/99", "DMY", IST)).toEqual({ date: "1999-09-01" });
  });

  it("rejects impossible dates and non-dates", () => {
    expect(parseDateTimeCell("2026-02-30", "DMY", IST)).toBeNull();
    expect(parseDateTimeCell("31/04/2026", "DMY", IST)).toBeNull();
    expect(parseDateTimeCell("2026-13-01", "DMY", IST)).toBeNull();
    expect(parseDateTimeCell("hello", "DMY", IST)).toBeNull();
    expect(parseDateTimeCell("", "DMY", IST)).toBeNull();
    expect(parseDateTimeCell("12345", "DMY", IST)).toBeNull();
  });

  it("accepts a leap day only in a leap year", () => {
    expect(parseDateTimeCell("2028-02-29", "DMY", IST)).toEqual({ date: "2028-02-29" });
    expect(parseDateTimeCell("2026-02-29", "DMY", IST)).toBeNull();
  });
});

describe("parseDateTimeCell: times and timezones", () => {
  it("treats a time with no offset as wall-clock time in the business timezone", () => {
    const parsed = parseDateTimeCell("2026-09-01 14:23:45", "DMY", IST)!;
    expect(parsed.date).toBe("2026-09-01");
    expect(parsed.instant?.toISOString()).toBe("2026-09-01T08:53:45.000Z");
  });

  it("honours an explicit offset (Shopify-style stamps)", () => {
    const parsed = parseDateTimeCell("2026-09-01 14:23:45 +0530", "DMY", IST)!;
    expect(parsed.instant?.toISOString()).toBe("2026-09-01T08:53:45.000Z");
    expect(parsed.date).toBe("2026-09-01");
  });

  it("assigns the calendar day in the business timezone, not the file's", () => {
    // 23:50 UTC on 1 Sep is already 05:20 on 2 Sep in India.
    expect(parseDateTimeCell("2026-09-01 23:50:00 +0000", "DMY", IST)?.date).toBe("2026-09-02");
    expect(parseDateTimeCell("2026-09-01T23:50:00Z", "DMY", IST)?.date).toBe("2026-09-02");
    // 01:00 at +0530 on 1 Sep is still 31 Aug in UTC.
    expect(parseDateTimeCell("2026-09-01 01:00:00 +0530", "DMY", "UTC")?.date).toBe("2026-08-31");
  });

  it("reads 12-hour times", () => {
    expect(parseDateTimeCell("Sep 1, 2026 2:30 PM", "DMY", IST)?.instant?.toISOString()).toBe("2026-09-01T09:00:00.000Z");
    expect(parseDateTimeCell("01/09/2026 12:15 AM", "DMY", IST)?.instant?.toISOString()).toBe("2026-08-31T18:45:00.000Z");
    expect(parseDateTimeCell("01/09/2026 13:00 PM", "DMY", IST)).toBeNull();
  });

  it("rejects out-of-range times", () => {
    expect(parseDateTimeCell("2026-09-01 25:00:00", "DMY", IST)).toBeNull();
    expect(parseDateTimeCell("2026-09-01 10:61:00", "DMY", IST)).toBeNull();
  });
});

describe("zonedToUtc", () => {
  it("converts wall-clock time using the zone's offset at that moment", () => {
    expect(zonedToUtc({ y: 2026, m: 9, d: 1, hh: 12, mm: 0, ss: 0 }, "Asia/Kolkata").toISOString()).toBe("2026-09-01T06:30:00.000Z");
    // New York is UTC-4 in summer and UTC-5 in winter.
    expect(zonedToUtc({ y: 2026, m: 7, d: 1, hh: 12, mm: 0, ss: 0 }, "America/New_York").toISOString()).toBe("2026-07-01T16:00:00.000Z");
    expect(zonedToUtc({ y: 2026, m: 1, d: 1, hh: 12, mm: 0, ss: 0 }, "America/New_York").toISOString()).toBe("2026-01-01T17:00:00.000Z");
  });
});

describe("hasTimeOfDay", () => {
  it("tells date-times from dates", () => {
    expect(hasTimeOfDay("2026-09-01 14:23:45")).toBe(true);
    expect(hasTimeOfDay("2026-09-01T14:23")).toBe(true);
    expect(hasTimeOfDay("2026-09-01")).toBe(false);
    expect(hasTimeOfDay("Sep 1, 2026 2:30 PM")).toBe(true);
  });
});
