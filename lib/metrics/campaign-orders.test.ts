import { describe, expect, it } from "vitest";
import { norm } from "./campaign-orders";

describe("norm", () => {
  it("ignores case, spacing and padding so a tag matches the campaign name", () => {
    expect(norm("  PARKER |  Catalog Sales ")).toBe("parker | catalog sales");
    expect(norm(null)).toBe("");
  });
});
