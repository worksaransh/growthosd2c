import { describe, expect, it } from "vitest";
import { maxOf, minOf, shareOf } from "./extent";

describe("maxOf and minOf", () => {
  it("find the extremes, with a floor or ceiling for an empty or all-negative list", () => {
    expect(maxOf([3, 9, 2])).toBe(9);
    expect(minOf([3, 9, 2])).toBe(2);
    expect(maxOf([], 0)).toBe(0);
    expect(maxOf([-5, -2], 0)).toBe(0);
    expect(minOf([], 0)).toBe(0);
  });

  it("don't run out of stack on a very long list (Math.max(...list) does)", () => {
    const long = Array.from({ length: 500_000 }, (_, i) => i);
    expect(() => Math.max(...long)).toThrow(RangeError);
    expect(maxOf(long)).toBe(499_999);
    expect(minOf(long)).toBe(0);
  });
});

describe("shareOf", () => {
  it("is each row's share of the shown rows when no whole is given", () => {
    expect(shareOf(25, [25, 75])).toBeCloseTo(0.25);
  });

  it("is a share of the real total when the list shows only the top few", () => {
    const top = [400, 300, 200]; // of a 2,000 total: these three are 45%, not 100%
    expect(top.map((value) => shareOf(value, top, 2000))).toEqual([0.2, 0.15, 0.1]);
    expect(top.reduce((sum, value) => sum + shareOf(value, top, 2000), 0)).toBeCloseTo(0.45);
  });

  it("is 0 when there is nothing to be a share of, and ignores negative values", () => {
    expect(shareOf(5, [0, 0])).toBe(0);
    expect(shareOf(5, [5], 0)).toBe(0);
    expect(shareOf(-5, [-5, 10])).toBe(0);
  });
});
