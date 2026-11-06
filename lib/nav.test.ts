import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { allModules, findGroupByPrefix, hidesFilters, isGroup, NAV } from "./nav";

const APP_FOLDER = path.join(process.cwd(), "app", "(app)");

/** Whether a screen has a page of its own (the "/" screen is the page at the root of the app folder). */
const hasPage = (screen: string) => existsSync(path.join(APP_FOLDER, ...screen.split("/").filter(Boolean), "page.tsx"));

describe("the navigation", () => {
  it("marks a screen Soon exactly when it has no page of its own", () => {
    const outOfStep = allModules()
      .filter((screen) => hasPage(screen.path) === Boolean(screen.soon))
      .map((screen) => `${screen.path} ${screen.soon ? "is marked soon but has a page" : "has no page but isn't marked soon"}`);
    expect(outOfStep).toEqual([]);
  });

  it("lists every screen once, at an absolute path", () => {
    const paths = allModules().map((screen) => screen.path);
    expect(new Set(paths).size).toBe(paths.length);
    for (const screen of paths) expect(screen).toMatch(/^\/([a-z0-9-]+(\/[a-z0-9-]+)*)?$/);
  });

  it("tells every Soon screen what it will show, so its page isn't an empty promise", () => {
    const bare = allModules()
      .filter((screen) => screen.soon && (screen.unlocks ?? []).length === 0)
      .map((screen) => screen.path);
    expect(bare).toEqual([]);
  });

  it("describes every screen", () => {
    for (const screen of allModules()) expect(screen.description.length).toBeGreaterThan(10);
  });

  it("hides the date filters on a Soon screen, where they'd do nothing", () => {
    for (const screen of allModules().filter((item) => item.soon)) expect(hidesFilters(screen)).toBe(true);
    expect(hidesFilters(undefined)).toBe(true);
    expect(hidesFilters(allModules().find((screen) => screen.path === "/revenue"))).toBe(false);
  });

  it("still sends a bare group prefix to the group's first screen", () => {
    for (const group of NAV.filter(isGroup)) {
      const prefix = group.children[0].path.split("/").slice(0, 2).join("/");
      if (group.children.every((child) => child.path.startsWith(`${prefix}/`))) expect(findGroupByPrefix(prefix)?.title).toBe(group.title);
    }
  });

  it("offers Team setup as a real screen", () => {
    const team = allModules().find((screen) => screen.path === "/settings/team");
    expect(team?.soon).toBeFalsy();
    expect(hasPage("/settings/team")).toBe(true);
  });
});
