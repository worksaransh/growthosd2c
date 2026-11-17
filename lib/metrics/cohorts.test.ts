import { describe, expect, it } from "vitest";
import { buildCohorts } from "./cohorts";

const sizes = [
  { cohort: "2026-08", size: 100, repeat60: 12, repeat90: 18 },
  { cohort: "2026-09", size: 200, repeat60: 20, repeat90: 30 },
  { cohort: "2026-11", size: 50, repeat60: 1, repeat90: 1 },
];
const activity = [
  { cohort: "2026-08", k: 0, active: 100, paid: 100_000 },
  { cohort: "2026-08", k: 1, active: 10, paid: 12_000 },
  { cohort: "2026-08", k: 2, active: 5, paid: 6_000 },
  { cohort: "2026-09", k: 0, active: 200, paid: 200_000 },
  { cohort: "2026-09", k: 1, active: 16, paid: 20_000 },
  { cohort: "2026-11", k: 0, active: 50, paid: 50_000 },
];

describe("cohort table", () => {
  const rows = buildCohorts(sizes, activity, "2026-11-17");
  const of = (cohort: string) => rows.find((row) => row.cohort === cohort)!;

  it("says what share of a cohort ordered again each month, and shows the unfinished month as a dash", () => {
    expect(of("2026-08").retention).toEqual([100, 10, 5, null]);
    expect(of("2026-09").retention).toEqual([100, 8, null]);
    expect(of("2026-11").retention).toEqual([null]);
  });

  it("adds up what each customer has paid, cumulatively, by the end of each finished month", () => {
    expect(of("2026-08").paidPerCustomer).toEqual([1000, 1120, 1180, null]);
    expect(of("2026-09").paidPerCustomer).toEqual([1000, 1100, null]);
  });

  it("gives second-order rates only once every customer has had 60 or 90 days to come back", () => {
    // On 17 Nov the August cohort (last day 31 Aug) has had 60 days, not yet 90; September has had neither.
    expect(of("2026-08").repeat60).toBe(12);
    expect(of("2026-08").repeat90).toBeNull();
    expect(of("2026-09").repeat60).toBeNull();
    expect(of("2026-11").repeat60).toBeNull();
    const later = buildCohorts(sizes, activity, "2026-12-05");
    expect(later.find((row) => row.cohort === "2026-08")?.repeat90).toBe(18);
    expect(later.find((row) => row.cohort === "2026-09")?.repeat60).toBe(10);
    expect(later.find((row) => row.cohort === "2026-09")?.repeat90).toBeNull();
  });

  it("lists the latest cohorts only, oldest first", () => {
    expect(buildCohorts(sizes, activity, "2026-11-17", 2).map((row) => row.cohort)).toEqual(["2026-09", "2026-11"]);
  });
});
