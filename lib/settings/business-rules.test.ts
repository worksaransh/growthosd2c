import { describe, expect, it } from "vitest";
import { MONTH_NAMES, checkBusinessInput, isKnownTimeZone, knownTimeZones } from "./business-rules";

const good = { name: "Luxor Office", timezone: "Asia/Kolkata", financialYearStart: 4 };
const refused = (input: object) => {
  const result = checkBusinessInput({ ...good, ...input });
  expect(result.ok).toBe(false);
  return (result as { ok: false; error: string }).error;
};

describe("the business's name, time zone and financial year", () => {
  it("accepts good settings and cleans the name", () => {
    expect(checkBusinessInput(good)).toEqual({ ok: true, value: good });
    expect(checkBusinessInput({ ...good, name: "  Luxor   Office  " })).toMatchObject({ ok: true, value: { name: "Luxor Office" } });
    expect(checkBusinessInput({ ...good, financialYearStart: "1" })).toMatchObject({ ok: true, value: { financialYearStart: 1 } });
  });

  it("needs a name of two to eighty characters without control characters", () => {
    expect(refused({ name: "" })).toMatch(/at least two characters/);
    expect(refused({ name: " A " })).toMatch(/at least two characters/);
    expect(refused({ name: "x".repeat(81) })).toMatch(/80 characters/);
    expect(refused({ name: "Lux\u0007or" })).toMatch(/can't be saved/);
    expect(refused({ name: 42 })).toMatch(/Enter the business's name/);
  });

  it("needs a real time zone, spelled the way the list spells it", () => {
    expect(refused({ timezone: "Mars/Olympus" })).toMatch(/time zone from the list/);
    expect(refused({ timezone: "asia/kolkata" })).toMatch(/time zone from the list/);
    expect(refused({ timezone: "" })).toMatch(/time zone from the list/);
    expect(refused({ timezone: null })).toMatch(/time zone from the list/);
    for (const zone of ["Asia/Kolkata", "UTC", "America/New_York", "Europe/London"]) expect(isKnownTimeZone(zone), zone).toBe(true);
  });

  it("needs a month from one to twelve", () => {
    for (const month of [0, 13, 4.5, "x", "", null, undefined, NaN]) expect(refused({ financialYearStart: month }), String(month)).toMatch(/month your financial year starts/);
    expect(MONTH_NAMES).toHaveLength(12);
    expect(MONTH_NAMES[3]).toBe("April");
  });

  it("lists time zones, India's among them, each one accepted", () => {
    const zones = knownTimeZones();
    expect(zones.length).toBeGreaterThan(100);
    expect(zones).toContain("Asia/Kolkata");
    expect(zones.every((zone) => isKnownTimeZone(zone))).toBe(true);
  });
});
