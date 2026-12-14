import { describe, expect, it } from "vitest";
import { callStats, isConnected, roundRobin } from "./team";
import { tierCuts, tierFor } from "./tiers";

describe("value tiers", () => {
  it("makes the top fifth big, the next three tenths medium, the rest small", () => {
    const values = Array.from({ length: 10 }, (_, i) => (i + 1) * 100); // 100..1000
    const cuts = tierCuts(values);
    const tiers = values.map((v) => tierFor(v, cuts));
    expect(tiers.filter((t) => t === "high")).toHaveLength(2);
    expect(tiers.filter((t) => t === "mid")).toHaveLength(3);
    expect(tiers.filter((t) => t === "low")).toHaveLength(5);
    expect(tierFor(1000, cuts)).toBe("high");
    expect(tierFor(100, cuts)).toBe("low");
  });
  it("copes with nothing and with every cart the same", () => {
    expect(tierFor(500, tierCuts([]))).toBe("low");
    expect(tierFor(500, tierCuts([500, 500, 500]))).toBe("high");
  });
});

describe("call statistics", () => {
  const at = (h: number) => new Date(Date.UTC(2026, 11, 14, h - 6, 30)); // h:00-ish IST: 5:30 behind... (UTC+5:30)
  it("counts a call as connected unless nobody answered or the number was wrong", () => {
    expect(["interested", "callback", "not_interested", "do_not_call"].every(isConnected)).toBe(true);
    expect(isConnected("no_answer")).toBe(false);
    expect(isConnected("wrong_number")).toBe(false);
  });
  it("sums by caller and by India hour", () => {
    const r = callStats([
      { userId: "a", status: "interested", at: new Date("2026-12-14T05:00:00Z") }, // 10:30 IST
      { userId: "a", status: "no_answer", at: new Date("2026-12-14T05:10:00Z") },
      { userId: "b", status: "callback", at: new Date("2026-12-14T11:00:00Z") }, // 16:30 IST
    ]);
    expect(r.byCaller.find((c) => c.userId === "a")).toMatchObject({ calls: 2, connected: 1, interested: 1, connectRate: 0.5 });
    expect(r.byHour.map((h) => [h.hour, h.calls, h.connected])).toEqual([[10, 2, 1], [16, 1, 1]]);
    void at;
  });
});

describe("round robin", () => {
  it("deals in turn so each caller gets a fair mix", () => {
    const m = roundRobin([{ id: "1" }, { id: "2" }, { id: "3" }, { id: "4" }, { id: "5" }], ["x", "y"]);
    expect(m.get("x")).toEqual(["1", "3", "5"]);
    expect(m.get("y")).toEqual(["2", "4"]);
  });
});
