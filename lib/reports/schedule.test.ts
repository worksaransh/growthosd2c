import { describe, expect, it } from "vitest";
import { isDue, periodOf, slotOf } from "./schedule";

describe("slots and periods", () => {
  it("finds the send day", () => {
    expect(slotOf("daily", "2026-12-14")).toBe("2026-12-14");
    expect(slotOf("weekly", "2026-12-14")).toBe("2026-12-14"); // a Monday
    expect(slotOf("weekly", "2026-12-17")).toBe("2026-12-14");
    expect(slotOf("weekly", "2026-12-20")).toBe("2026-12-14"); // Sunday
    expect(slotOf("monthly", "2026-12-17")).toBe("2026-12-01");
  });
  it("covers whole days before the send day", () => {
    expect(periodOf("daily", "2026-12-14")).toEqual({ from: "2026-12-13", to: "2026-12-13" });
    expect(periodOf("weekly", "2026-12-14")).toEqual({ from: "2026-12-07", to: "2026-12-13" });
    expect(periodOf("monthly", "2026-12-01")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(periodOf("monthly", "2027-01-01")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });
  it("is due once per slot, from its hour, and a missed slot is sent late", () => {
    const s = { frequency: "daily" as const, sendHour: 8, lastSlot: "2026-12-13" };
    expect(isDue(s, "2026-12-14", 7)).toBe(false);
    expect(isDue(s, "2026-12-14", 8)).toBe(true);
    expect(isDue({ ...s, lastSlot: "2026-12-14" }, "2026-12-14", 20)).toBe(false);
    expect(isDue({ frequency: "weekly", sendHour: 8, lastSlot: "2026-12-07" }, "2026-12-16", 1)).toBe(true); // Monday's was missed
    expect(isDue({ frequency: "weekly", sendHour: 8, lastSlot: "2026-12-14" }, "2026-12-16", 9)).toBe(false);
  });
});
