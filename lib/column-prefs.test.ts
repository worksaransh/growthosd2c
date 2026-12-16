import { describe, expect, it } from "vitest";
import { hideCss, parseHidden, toggleColumn } from "./column-prefs";

describe("column prefs", () => {
  const all = ["a", "b", "c"];
  it("toggles a column off and on", () => {
    expect(toggleColumn([], "a", all)).toEqual(["a"]);
    expect(toggleColumn(["a"], "a", all)).toEqual([]);
  });
  it("never hides the last visible column", () => {
    expect(toggleColumn(["a", "b"], "c", all)).toEqual(["a", "b"]);
  });
  it("drops stored keys that no longer exist and survives junk", () => {
    expect(parseHidden(JSON.stringify(["a", "gone", 3]), all)).toEqual(["a"]);
    expect(parseHidden("nope", all)).toEqual([]);
    expect(parseHidden(null, all)).toEqual([]);
  });
  it("writes CSS only for safe names", () => {
    expect(hideCss("orders", ["a", "b c", 'x"]'])).toBe('[data-dt="orders"] [data-col="a"]{display:none}');
    expect(hideCss('bad"id', ["a"])).toBe("");
  });
});
