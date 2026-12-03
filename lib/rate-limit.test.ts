import { beforeEach, describe, expect, it } from "vitest";
import { allow, resetRateLimits } from "./rate-limit";

describe("allow", () => {
  beforeEach(resetRateLimits);
  it("refuses the call after the limit, per key", () => {
    for (let i = 0; i < 3; i++) expect(allow("a", 3, 1000, 100)).toBe(true);
    expect(allow("a", 3, 1000, 100)).toBe(false);
    expect(allow("b", 3, 1000, 100)).toBe(true);
  });
  it("lets calls through again once the window has passed", () => {
    for (let i = 0; i < 3; i++) allow("a", 3, 1000, 100);
    expect(allow("a", 3, 1000, 1200)).toBe(true);
  });
});
