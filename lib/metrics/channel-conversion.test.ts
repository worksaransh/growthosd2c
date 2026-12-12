import { describe, expect, it } from "vitest";
import { groupConversion } from "./channel-conversion";

describe("groupConversion", () => {
  const traffic = [
    { channel: "Paid Social", sessions: 1000 },
    { channel: "Paid Search", sessions: 300 },
    { channel: "Cross-network", sessions: 200 },
    { channel: "Direct", sessions: 400 },
    { channel: "Unassigned", sessions: 100 },
  ];
  const orders = [
    { channel: "Meta ads", orders: 10, value: 9000 },
    { channel: "Google ads", orders: 5, value: 4000 },
    { channel: "Direct", orders: 5, value: 3000 },
    { channel: "Kwikengage", orders: 7, value: 6000 },
  ];
  it("adds the GA channels that belong to a group and divides the group's orders by them", () => {
    const rows = groupConversion(traffic, orders);
    expect(rows.find((r) => r.label === "Meta ads")).toMatchObject({ sessions: 1000, orders: 10, value: 9000, rate: 0.01 });
    expect(rows.find((r) => r.label === "Google ads")).toMatchObject({ sessions: 500, orders: 5, rate: 0.01 });
    expect(rows.find((r) => r.label === "Direct and untagged")).toMatchObject({ sessions: 500, orders: 5, rate: 0.01 });
  });
  it("leaves out a channel GA has no equivalent for, and groups with nothing in them", () => {
    const rows = groupConversion(traffic, orders);
    expect(rows.some((r) => r.label === "Referral")).toBe(false);
    expect(rows.reduce((sum, r) => sum + r.orders, 0)).toBe(20);
  });
  it("gives no rate when a group has orders but no sessions", () => {
    expect(groupConversion([], [{ channel: "Meta ads", orders: 3, value: 1 }])).toEqual([expect.objectContaining({ label: "Meta ads", sessions: 0, orders: 3, rate: null })]);
  });
  it("sorts by sessions, biggest first", () => {
    expect(groupConversion(traffic, orders).map((r) => r.label)).toEqual(["Meta ads", "Google ads", "Direct and untagged"]);
  });
});
