import { describe, expect, it } from "vitest";
import { addView, parseViews, removeView, viewHref, MAX_VIEWS } from "./saved-views";

describe("saved views", () => {
  it("adds a view, trims the name and drops a leading ?", () => {
    const { views, error } = addView([], { name: "  Last week  ", path: "/orders", search: "?range=7d" }, "a");
    expect(error).toBeUndefined();
    expect(views).toEqual([{ id: "a", name: "Last week", path: "/orders", search: "range=7d" }]);
    expect(viewHref(views[0])).toBe("/orders?range=7d");
  });

  it("refuses an empty name, a repeated name on the same screen, and too many", () => {
    expect(addView([], { name: " ", path: "/orders", search: "" }, "a").error).toBeTruthy();
    const one = addView([], { name: "A", path: "/orders", search: "" }, "a").views;
    expect(addView(one, { name: "a", path: "/orders", search: "x=1" }, "b").error).toBeTruthy();
    expect(addView(one, { name: "A", path: "/revenue", search: "" }, "b").error).toBeUndefined();
    const many = Array.from({ length: MAX_VIEWS }, (_, i) => ({ id: String(i), name: `v${i}`, path: "/p", search: "" }));
    expect(addView(many, { name: "more", path: "/p", search: "" }, "z").error).toBeTruthy();
  });

  it("removes by id", () => {
    expect(removeView([{ id: "a", name: "A", path: "/x", search: "" }], "a")).toEqual([]);
  });

  it("ignores stored junk and links that leave the app", () => {
    expect(parseViews(null)).toEqual([]);
    expect(parseViews("not json")).toEqual([]);
    expect(parseViews(JSON.stringify([{ id: "a", name: "ok", path: "/orders", search: "" }, { id: "b", name: "bad", path: "//evil.com", search: "" }, { id: 3 }]))).toEqual([{ id: "a", name: "ok", path: "/orders", search: "" }]);
  });
});
