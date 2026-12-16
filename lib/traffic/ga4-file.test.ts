import { describe, expect, it } from "vitest";
import { readGa4Csv } from "./ga4-file";

const CSV = "# ------\n# Traffic acquisition\n# Account: X\n# \n" +
  "Session primary channel group (Default channel group),Date,Sessions,Engaged sessions,Engagement rate,Total revenue\n" +
  "Paid Social,20261126,367,140,0.38,1982.99999\n" +
  "Direct,20261126,10,5,0.5,0\n";

describe("readGa4Csv", () => {
  it("skips the # comment lines, turns 20261126 into a day and reads sessions, engaged sessions and revenue", () => {
    const rows = readGa4Csv(CSV);
    expect(rows).toEqual([
      { day: "2026-11-26", channel: "Paid Social", sessions: 367, users: 0, engagedSessions: 140, purchases: 0, revenue: 1983 },
      { day: "2026-11-26", channel: "Direct", sessions: 10, users: 0, engagedSessions: 5, purchases: 0, revenue: 0 },
    ]);
  });
  it("refuses a report that has no Date column", () => {
    expect(() => readGa4Csv("Session primary channel group (Default channel group),Sessions\nDirect,5\n")).toThrow(/Date column/);
  });
});
