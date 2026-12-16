import { describe, expect, it } from "vitest";
import { matches } from "./CommandPalette";

const entry = { path: "/revenue", title: "Revenue", group: "Sales", description: "Net revenue, discounts and refunds over time." };

describe("command palette matching", () => {
  it("needs every typed word to appear, in any order and any case", () => {
    expect(matches(entry, "refunds REVENUE")).toBe(true);
    expect(matches(entry, "revenue shipping")).toBe(false);
  });
  it("matches the group name too", () => {
    expect(matches(entry, "sales")).toBe(true);
  });
});
