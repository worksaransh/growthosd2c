import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ImportCoverage } from "@/lib/metrics/coverage";
import { LineChart, gapsOf, runsOf, type Point } from "./LineChart";
import { SignedBars } from "./SignedBars";
import { coveredCompare, coveredPoints, isCoveredDay } from "./points";

// Orders imported 1–10 Jan and 20–31 Jan: 11–19 Jan has no file.
const COVERAGE: ImportCoverage = { from: "2026-01-01", to: "2026-01-31", gaps: [{ from: "2026-01-11", to: "2026-01-19" }] };
const day = (n: number) => `2026-01-${String(n).padStart(2, "0")}`;
const series = (from: number, to: number, value = (n: number) => n) => Array.from({ length: to - from + 1 }, (_, i) => ({ day: day(from + i), value: value(from + i) }));

describe("isCoveredDay", () => {
  it("is true inside the imported dates and outside the gaps between files", () => {
    for (const n of [1, 5, 10, 20, 31]) expect(isCoveredDay(day(n), COVERAGE), day(n)).toBe(true);
  });

  it("is false in a gap, before the first file and after the last, and with no files at all", () => {
    for (const n of [11, 15, 19]) expect(isCoveredDay(day(n), COVERAGE), day(n)).toBe(false);
    expect(isCoveredDay("2025-12-31", COVERAGE)).toBe(false);
    expect(isCoveredDay("2026-02-01", COVERAGE)).toBe(false);
    expect(isCoveredDay(day(5), null)).toBe(false);
  });
});

describe("coveredPoints and coveredCompare", () => {
  it("keeps a real zero as zero and turns days no file covers into no data", () => {
    const days = series(8, 21, (n) => (n === 9 ? 0 : n * 100));
    const points = coveredPoints(days, COVERAGE, (d) => d.value);
    expect(points.find((p) => p.x === day(9))?.y).toBe(0); // covered, and nothing sold: a true zero
    expect(points.filter((p) => p.y === null).map((p) => p.x)).toEqual(Array.from({ length: 9 }, (_, i) => day(11 + i)));
    expect(points.find((p) => p.x === day(20))?.y).toBe(2000);
  });

  it("is no line at all for a previous period that was never imported, not a flat line of zeros", () => {
    const current = coveredPoints(series(1, 5), COVERAGE, (d) => d.value);
    const compare = coveredCompare(series(1, 5).map((d) => ({ day: `2025-12-${String(d.value).padStart(2, "0")}`, value: 0 })), current, COVERAGE, (d) => d.value);
    expect(compare.map((p) => p.y)).toEqual([null, null, null, null, null]);
    expect(compare.map((p) => p.x)).toEqual(current.map((p) => p.x)); // laid along this period's days
  });
});

describe("runsOf and gapsOf", () => {
  const points: Point[] = [1, 2, null, null, 5, null, 7, 8].map((y, i) => ({ x: day(i + 1), y }));

  it("split a series into stretches with data and stretches without", () => {
    expect(runsOf(points)).toEqual([{ from: 0, to: 1 }, { from: 4, to: 4 }, { from: 6, to: 7 }]);
    expect(gapsOf(points)).toEqual([{ from: 2, to: 3 }, { from: 5, to: 5 }]);
  });
});

describe("the charts", () => {
  const format = (value: number) => `₹${value}`;
  const points: Point[] = [10, 20, null, null, 50].map((y, i) => ({ x: day(i + 1), y }));

  it("break the line and shade the days with no data instead of drawing zero", () => {
    const html = renderToStaticMarkup(createElement(LineChart, { label: "Revenue", points, format }));
    expect(html).toContain("no data (no imported file covers these days)");
    expect(html).toContain("No data on these days");
    expect(html).toContain("3 with data");
    expect(html).not.toContain("₹0:"); // no tooltip says a missing day was zero
    const pathD = [...html.matchAll(/<path d="([^"]+)" fill="none" stroke="var\(--accent\)"/g)].map((m) => m[1])[0];
    expect(pathD.split("M").length - 1).toBe(2); // two separate stretches: Jan 1–2 and Jan 5
  });

  it("say so when no day has data", () => {
    const html = renderToStaticMarkup(createElement(LineChart, { label: "Revenue", points: points.map((p) => ({ ...p, y: null })), format }));
    expect(html).toContain("No data for these days");
    expect(html).not.toContain("<svg");
  });

  it("draw a real zero as a point on the line", () => {
    const html = renderToStaticMarkup(createElement(LineChart, { label: "Revenue", points: [{ x: day(1), y: 5 }, { x: day(2), y: 0 }, { x: day(3), y: 4 }], format }));
    expect(html).toContain("₹0</title>");
    expect(html).not.toContain("no data");
  });

  it("leave a bar out, and shade the day, when there is no data (signed bars)", () => {
    const html = renderToStaticMarkup(createElement(SignedBars, { label: "Contribution", points: [{ x: day(1), y: 100 }, { x: day(2), y: null }, { x: day(3), y: -40 }], format }));
    expect(html).toContain("2 with data");
    expect(html).toContain("no data (no imported file covers this day)");
    expect((html.match(/<rect /g) ?? []).length).toBe(3); // one shaded gap and two bars
  });
});
