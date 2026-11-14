import { describe, expect, it } from "vitest";
import {
  DEFAULT_FILTERS,
  addDays,
  addMonths,
  comparedWith,
  filtersProblem,
  filtersToSearchParams,
  formatRange,
  parseFilters,
  rangeLength,
  resolveCompare,
  resolveFilters,
  resolveRange,
  todayInTimezone,
  type Filters,
} from "./date-range";

const APRIL = 4;

describe("todayInTimezone", () => {
  it("uses the business timezone, not the machine's", () => {
    const instant = new Date("2026-10-11T20:00:00Z");
    expect(todayInTimezone("Asia/Kolkata", instant)).toBe("2026-10-12");
    expect(todayInTimezone("UTC", instant)).toBe("2026-10-11");
    expect(todayInTimezone("America/Los_Angeles", new Date("2026-10-12T05:00:00Z"))).toBe("2026-10-11");
  });
});

describe("addDays / addMonths", () => {
  it("rolls across month and year boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
  });

  it("clamps the day when the target month is shorter", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2026-03-31", -1)).toBe("2026-02-28");
    expect(addMonths("2028-02-29", 12)).toBe("2029-02-28");
    expect(addMonths("2026-01-15", -2)).toBe("2025-11-15");
  });
});

describe("resolveRange (fiscal year starting April)", () => {
  const today = "2026-10-12";

  it("resolves the rolling presets", () => {
    expect(resolveRange("today", today, APRIL)).toEqual({ from: "2026-10-12", to: "2026-10-12" });
    expect(resolveRange("yesterday", today, APRIL)).toEqual({ from: "2026-10-11", to: "2026-10-11" });
    expect(resolveRange("last_7_days", today, APRIL)).toEqual({ from: "2026-10-06", to: "2026-10-12" });
    expect(resolveRange("last_30_days", today, APRIL)).toEqual({ from: "2026-09-13", to: "2026-10-12" });
  });

  it("includes today in the rolling windows (exactly 7 and 30 days)", () => {
    expect(rangeLength(resolveRange("last_7_days", today, APRIL))).toBe(7);
    expect(rangeLength(resolveRange("last_30_days", today, APRIL))).toBe(30);
  });

  it("resolves calendar months", () => {
    expect(resolveRange("this_month", today, APRIL)).toEqual({ from: "2026-10-01", to: "2026-10-12" });
    expect(resolveRange("last_month", today, APRIL)).toEqual({ from: "2026-09-01", to: "2026-09-30" });
    expect(resolveRange("last_month", "2026-03-15", APRIL)).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(resolveRange("last_month", "2026-01-10", APRIL)).toEqual({ from: "2025-12-01", to: "2025-12-31" });
  });

  it("resolves fiscal quarters and year-to-date", () => {
    expect(resolveRange("this_quarter", today, APRIL)).toEqual({ from: "2026-10-01", to: "2026-10-12" });
    expect(resolveRange("last_quarter", today, APRIL)).toEqual({ from: "2026-07-01", to: "2026-09-30" });
    expect(resolveRange("year_to_date", today, APRIL)).toEqual({ from: "2026-04-01", to: "2026-10-12" });
  });

  it("handles a quarter that began in the previous calendar year", () => {
    expect(resolveRange("this_quarter", "2026-02-10", APRIL)).toEqual({ from: "2026-01-01", to: "2026-02-10" });
    expect(resolveRange("last_quarter", "2026-02-10", APRIL)).toEqual({ from: "2025-10-01", to: "2025-12-31" });
    expect(resolveRange("year_to_date", "2026-02-10", APRIL)).toEqual({ from: "2025-04-01", to: "2026-02-10" });
  });

  it("handles the first day of a fiscal year", () => {
    expect(resolveRange("this_quarter", "2026-04-01", APRIL)).toEqual({ from: "2026-04-01", to: "2026-04-01" });
    expect(resolveRange("last_quarter", "2026-04-01", APRIL)).toEqual({ from: "2026-01-01", to: "2026-03-31" });
    expect(resolveRange("year_to_date", "2026-04-01", APRIL)).toEqual({ from: "2026-04-01", to: "2026-04-01" });
  });

  it("follows the configured fiscal year start", () => {
    expect(resolveRange("this_quarter", today, 1)).toEqual({ from: "2026-10-01", to: "2026-10-12" });
    expect(resolveRange("year_to_date", today, 1)).toEqual({ from: "2026-01-01", to: "2026-10-12" });
    expect(resolveRange("this_quarter", today, 2)).toEqual({ from: "2026-08-01", to: "2026-10-12" });
  });
});

describe("resolveCompare", () => {
  it("previous_period is the adjacent window of equal length", () => {
    const range = { from: "2026-09-13", to: "2026-10-12" };
    const previous = resolveCompare({ preset: "previous_period" }, range);
    expect(previous).toEqual({ from: "2026-08-14", to: "2026-09-12" });
    expect(rangeLength(previous)).toBe(rangeLength(range));
  });

  it("previous_month compares a full month against the whole previous month", () => {
    expect(resolveCompare({ preset: "previous_month" }, { from: "2026-09-01", to: "2026-09-30" })).toEqual({
      from: "2026-08-01",
      to: "2026-08-31",
    });
    expect(resolveCompare({ preset: "previous_month" }, { from: "2026-03-01", to: "2026-03-31" })).toEqual({
      from: "2026-02-01",
      to: "2026-02-28",
    });
  });

  it("previous_month keeps a partial range's dates", () => {
    expect(resolveCompare({ preset: "previous_month" }, { from: "2026-10-01", to: "2026-10-12" })).toEqual({
      from: "2026-09-01",
      to: "2026-09-12",
    });
  });

  it("previous_year handles leap days", () => {
    expect(resolveCompare({ preset: "previous_year" }, { from: "2028-02-01", to: "2028-02-29" })).toEqual({
      from: "2027-02-01",
      to: "2027-02-28",
    });
    expect(resolveCompare({ preset: "previous_year" }, { from: "2027-02-01", to: "2027-02-28" })).toEqual({
      from: "2026-02-01",
      to: "2026-02-28",
    });
    expect(resolveCompare({ preset: "previous_year" }, { from: "2026-10-01", to: "2026-10-12" })).toEqual({
      from: "2025-10-01",
      to: "2025-10-12",
    });
  });

  it("custom passes the chosen range through", () => {
    const custom = { from: "2026-01-01", to: "2026-01-31" };
    expect(resolveCompare({ preset: "custom", range: custom }, { from: "2026-02-01", to: "2026-02-28" })).toEqual(custom);
  });
});

describe("parseFilters", () => {
  it("defaults when nothing is supplied", () => {
    expect(parseFilters({})).toEqual(DEFAULT_FILTERS);
  });

  it("reads presets and takes the first value of a repeated param", () => {
    expect(parseFilters({ range: "this_month", compare: "previous_year" })).toEqual({
      range: { preset: "this_month" },
      compare: { preset: "previous_year" },
    });
    expect(parseFilters({ range: ["yesterday", "today"] }).range).toEqual({ preset: "yesterday" });
  });

  it("falls back to the default for unknown presets", () => {
    expect(parseFilters({ range: "last_century", compare: "whenever" })).toEqual(DEFAULT_FILTERS);
  });

  it("accepts a valid custom range", () => {
    expect(parseFilters({ range: "custom", from: "2026-09-01", to: "2026-09-30" }).range).toEqual({
      preset: "custom",
      range: { from: "2026-09-01", to: "2026-09-30" },
    });
  });

  it("rejects custom ranges that are incomplete, reversed, or impossible", () => {
    expect(parseFilters({ range: "custom" }).range).toEqual(DEFAULT_FILTERS.range);
    expect(parseFilters({ range: "custom", from: "2026-09-30", to: "2026-09-01" }).range).toEqual(DEFAULT_FILTERS.range);
    expect(parseFilters({ range: "custom", from: "2026-02-30", to: "2026-03-05" }).range).toEqual(DEFAULT_FILTERS.range);
    expect(parseFilters({ range: "custom", from: "not-a-date", to: "2026-03-05" }).range).toEqual(DEFAULT_FILTERS.range);
  });

  it("round-trips through filtersToSearchParams", () => {
    const cases: Filters[] = [
      DEFAULT_FILTERS,
      { range: { preset: "last_quarter" }, compare: { preset: "previous_month" } },
      {
        range: { preset: "custom", range: { from: "2026-09-01", to: "2026-09-30" } },
        compare: { preset: "custom", range: { from: "2026-08-01", to: "2026-08-31" } },
      },
    ];
    for (const filters of cases) {
      const params = Object.fromEntries(filtersToSearchParams(filters));
      expect(parseFilters(params)).toEqual(filters);
    }
  });

  it("keeps the default view's URL clean", () => {
    expect(filtersToSearchParams(DEFAULT_FILTERS).toString()).toBe("");
  });
});

describe("resolveFilters", () => {
  it("resolves the default view end to end", () => {
    expect(resolveFilters(DEFAULT_FILTERS, "2026-10-12", APRIL)).toEqual({
      range: { from: "2026-09-13", to: "2026-10-12" },
      compare: { from: "2026-08-14", to: "2026-09-12" },
    });
  });
});

describe("formatRange", () => {
  it("collapses shared year and month", () => {
    expect(formatRange({ from: "2026-10-12", to: "2026-10-12" })).toBe("12 Oct 2026");
    expect(formatRange({ from: "2026-10-01", to: "2026-10-12" })).toBe("1–12 Oct 2026");
    expect(formatRange({ from: "2026-09-13", to: "2026-10-12" })).toBe("13 Sep – 12 Oct 2026");
    expect(formatRange({ from: "2025-12-20", to: "2026-01-05" })).toBe("20 Dec 2025 – 5 Jan 2026");
  });
});

describe("comparedWith", () => {
  const sep = { from: "2026-09-01", to: "2026-09-30" };
  it("names a preset comparison in lower case, to follow the word 'vs'", () => {
    expect(comparedWith("previous_period", sep)).toBe("previous period");
    expect(comparedWith("previous_month", sep)).toBe("previous month");
    expect(comparedWith("previous_year", sep)).toBe("previous year");
  });
  it("gives the dates when the comparison was picked by hand", () => {
    expect(comparedWith("custom", sep)).toBe("1–30 Sep 2026");
  });
});

describe("the longest range that is accepted", () => {
  const days = (from: string, to: string) => ({ range: "custom", from, to });

  it("accepts a range of up to 1,830 days and falls back to the default for a longer one", () => {
    const ok = parseFilters(days("2021-11-14", "2026-11-12")); // 1,825 days
    expect(ok.range).toEqual({ preset: "custom", range: { from: "2021-11-14", to: "2026-11-12" } });
    const edge = parseFilters(days("2021-11-14", "2026-11-17")); // exactly 1,830 days
    expect(edge.range.preset).toBe("custom");
    expect(parseFilters(days("2021-11-14", "2026-11-18")).range).toEqual(DEFAULT_FILTERS.range); // 1,831
    expect(parseFilters(days("0100-01-01", "9999-12-31")).range).toEqual(DEFAULT_FILTERS.range);
  });

  it("holds for the comparison range too", () => {
    const filters = parseFilters({ compare: "custom", cfrom: "2000-01-01", cto: "2026-01-01" });
    expect(filters.compare).toEqual(DEFAULT_FILTERS.compare);
    expect(parseFilters({ compare: "custom", cfrom: "2026-01-01", cto: "2026-03-01" }).compare.preset).toBe("custom");
  });

  it("says why a range can't be used, so a screen can tell the person and a download can refuse", () => {
    expect(filtersProblem(days("2026-01-01", "2026-03-01"))).toBeNull();
    expect(filtersProblem({})).toBeNull();
    expect(filtersProblem({ range: "last_7_days" })).toBeNull();
    expect(filtersProblem(days("2000-01-01", "2026-01-01"))).toMatch(/date range is longer than five years/);
    expect(filtersProblem(days("2026-03-01", "2026-01-01"))).toMatch(/starts after it ends/);
    expect(filtersProblem(days("nope", "2026-01-01"))).toMatch(/aren't valid dates/);
    expect(filtersProblem({ compare: "custom", cfrom: "1990-01-01", cto: "2026-01-01" })).toMatch(/comparison range is longer than five years/);
    expect(filtersProblem({ range: "custom", from: "2026-03-01", to: "2026-01-01", compare: "custom", cfrom: "1990-01-01", cto: "2026-01-01" })).toMatch(/date range starts after it ends/);
  });
});
