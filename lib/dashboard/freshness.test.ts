import { describe, expect, it } from "vitest";
import { freshness } from "./freshness";

describe("data freshness", () => {
  it("is fresh for up to two days, getting old for up to a week, old after that", () => {
    expect(freshness("2026-11-17", "2026-11-17")).toEqual({ state: "fresh", upTo: "2026-11-17", daysOld: 0 });
    expect(freshness("2026-11-15", "2026-11-17").state).toBe("fresh");
    expect(freshness("2026-11-14", "2026-11-17").state).toBe("aging");
    expect(freshness("2026-11-10", "2026-11-17").state).toBe("aging");
    expect(freshness("2026-11-09", "2026-11-17")).toEqual({ state: "old", upTo: "2026-11-09", daysOld: 8 });
  });
  it("says no data when nothing is imported, and never counts a future day as negative age", () => {
    expect(freshness(null, "2026-11-17")).toEqual({ state: "none", upTo: null, daysOld: null });
    expect(freshness("2026-11-20", "2026-11-17").daysOld).toBe(0);
  });
});
