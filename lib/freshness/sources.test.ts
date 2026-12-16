import { describe, expect, it } from "vitest";
import { freshnessLevel } from "./sources";

const now = new Date("2026-12-12T12:00:00Z");
describe("freshnessLevel", () => {
  it("is none when nothing is loaded", () => expect(freshnessLevel({ latest: null, staleAfterDays: 2 }, now)).toBe("none"));
  it("is fresh inside the allowed age and stale past it", () => {
    expect(freshnessLevel({ latest: new Date("2026-12-11T12:00:00Z"), staleAfterDays: 2 }, now)).toBe("fresh");
    expect(freshnessLevel({ latest: new Date("2026-12-09T12:00:00Z"), staleAfterDays: 2 }, now)).toBe("stale");
  });
});
