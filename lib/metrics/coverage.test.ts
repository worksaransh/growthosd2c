import { describe, expect, it } from "vitest";
import { gapsBetween, gapsWithin, intersectCoverage, mergeSpans, missingSpans, rangeCoverage, type ImportCoverage } from "./coverage";

const span = (from: string, to: string) => ({ from, to });

describe("joining spans", () => {
  it("sorts them and joins the ones that overlap or touch", () => {
    expect(mergeSpans([span("2026-02-01", "2026-02-28"), span("2026-01-01", "2026-01-31"), span("2026-01-20", "2026-01-25")])).toEqual([span("2026-01-01", "2026-02-28")]);
  });

  it("keeps separate spans separate, and across a month or year end", () => {
    expect(mergeSpans([span("2026-01-01", "2026-01-31"), span("2026-03-01", "2026-03-31")])).toHaveLength(2);
    expect(mergeSpans([span("2025-12-01", "2025-12-31"), span("2026-01-01", "2026-01-15")])).toEqual([span("2025-12-01", "2026-01-15")]);
  });

  it("ignores a span that ends before it starts", () => {
    expect(mergeSpans([span("2026-02-10", "2026-02-01")])).toEqual([]);
  });
});

describe("gaps between imported files", () => {
  it("finds the days nothing covers", () => {
    expect(gapsBetween([span("2026-01-01", "2026-01-31"), span("2026-03-01", "2026-03-31")])).toEqual([span("2026-02-01", "2026-02-28")]);
  });

  it("finds none when the files meet, overlap, or there is one", () => {
    expect(gapsBetween([span("2026-01-01", "2026-01-31"), span("2026-02-01", "2026-02-28")])).toEqual([]);
    expect(gapsBetween([span("2026-01-01", "2026-02-15"), span("2026-02-01", "2026-02-28")])).toEqual([]);
    expect(gapsBetween([span("2026-01-01", "2026-01-31")])).toEqual([]);
  });

  it("cuts gaps to the window asked about, and shows none when the files' dates are unknown", () => {
    const spans = [span("2026-01-01", "2026-01-10"), span("2026-01-20", "2026-01-31")];
    expect(gapsWithin(spans, "2026-01-01", "2026-01-31")).toEqual([span("2026-01-11", "2026-01-19")]);
    expect(gapsWithin(spans, "2026-01-15", "2026-01-31")).toEqual([span("2026-01-15", "2026-01-19")]);
    expect(gapsWithin(spans, "2026-01-21", "2026-01-31")).toEqual([]);
    expect(gapsWithin(null, "2026-01-01", "2026-01-31")).toEqual([]);
  });
});

describe("how much of a period is covered", () => {
  const coverage: ImportCoverage = { from: "2026-01-01", to: "2026-03-31", gaps: [span("2026-02-01", "2026-02-28")] };

  it("is complete only when every day is", () => {
    expect(rangeCoverage(span("2026-01-05", "2026-01-20"), coverage)).toBe("complete");
    expect(rangeCoverage(span("2026-03-01", "2026-03-31"), coverage)).toBe("complete");
  });

  it("is partial when the period reaches past the data or across a gap", () => {
    expect(rangeCoverage(span("2025-12-15", "2026-01-15"), coverage)).toBe("partial");
    expect(rangeCoverage(span("2026-03-15", "2026-04-15"), coverage)).toBe("partial");
    expect(rangeCoverage(span("2026-01-15", "2026-02-15"), coverage)).toBe("partial");
    expect(rangeCoverage(span("2026-01-01", "2026-03-31"), coverage)).toBe("partial");
  });

  it("is none for a period that lies in a gap, or outside the data altogether", () => {
    expect(rangeCoverage(span("2026-02-01", "2026-02-28"), coverage)).toBe("none");
    expect(rangeCoverage(span("2026-02-10", "2026-02-12"), coverage)).toBe("none");
    expect(rangeCoverage(span("2025-01-01", "2025-12-31"), coverage)).toBe("none");
    expect(rangeCoverage(span("2026-04-01", "2026-04-30"), coverage)).toBe("none");
    expect(rangeCoverage(span("2026-01-01", "2026-01-31"), null)).toBe("none");
  });
});

describe("which days of a period are missing", () => {
  const coverage: ImportCoverage = { from: "2026-01-01", to: "2026-03-31", gaps: [span("2026-02-01", "2026-02-28")] };

  it("lists the days before, between and after the data", () => {
    expect(missingSpans(span("2025-12-20", "2026-04-10"), coverage)).toEqual([span("2025-12-20", "2025-12-31"), span("2026-02-01", "2026-02-28"), span("2026-04-01", "2026-04-10")]);
  });

  it("lists nothing for a covered period, and the whole period when there is no data", () => {
    expect(missingSpans(span("2026-01-05", "2026-01-20"), coverage)).toEqual([]);
    expect(missingSpans(span("2026-01-05", "2026-01-20"), null)).toEqual([span("2026-01-05", "2026-01-20")]);
  });

  it("handles a period wholly before or after the data", () => {
    expect(missingSpans(span("2025-11-01", "2025-11-30"), coverage)).toEqual([span("2025-11-01", "2025-11-30")]);
    expect(missingSpans(span("2026-05-01", "2026-05-31"), coverage)).toEqual([span("2026-05-01", "2026-05-31")]);
  });
});

describe("days covered by every ad platform", () => {
  it("starts at the latest start, ends at the earliest end, and keeps every gap", () => {
    const meta: ImportCoverage = { from: "2026-01-01", to: "2026-06-30", gaps: [span("2026-03-01", "2026-03-31")] };
    const google: ImportCoverage = { from: "2026-02-01", to: "2026-05-31", gaps: [span("2026-04-10", "2026-04-20")] };
    expect(intersectCoverage([meta, google])).toEqual({ from: "2026-02-01", to: "2026-05-31", gaps: [span("2026-03-01", "2026-03-31"), span("2026-04-10", "2026-04-20")] });
  });

  it("ignores a platform that has no data, and is empty when none do or they never overlap", () => {
    const meta: ImportCoverage = { from: "2026-01-01", to: "2026-01-31", gaps: [] };
    expect(intersectCoverage([meta, null])).toEqual(meta);
    expect(intersectCoverage([null, null])).toBeNull();
    expect(intersectCoverage([meta, { from: "2026-07-01", to: "2026-07-31", gaps: [] }])).toBeNull();
  });
});
