import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { allModules, childBlocks, findGroupByPrefix, hidesFilters, isGroup, NAV, NAV_SECTIONS, sectionedNav, type NavItem } from "./nav";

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

describe("how the sidebar presents the navigation", () => {
  it("puts every top-level item in exactly one section, so nothing drops out of the menu", () => {
    const sections = sectionedNav(NAV);
    const shown = sections.flatMap((section) => section.items.map((item) => item.title));
    expect([...shown].sort()).toEqual(NAV.map((item) => item.title).sort());
    expect(new Set(shown).size).toBe(shown.length);
  });

  it("names only items that exist, and puts an unlisted one under More", () => {
    const titles = new Set(NAV.map((item) => item.title));
    for (const section of NAV_SECTIONS) for (const title of section.titles) expect(titles.has(title), title).toBe(true);
    const extra = { path: "/zz", title: "Zed", icon: NAV[0].icon, description: "A new screen nobody listed." } as NavItem;
    expect(sectionedNav([...NAV, extra]).at(-1)).toEqual({ label: "More", items: [extra] });
  });

  it("keeps every screen of every group, once, when it is split under sub-headings", () => {
    for (const group of NAV.filter(isGroup)) {
      const paths = childBlocks(group).flatMap((block) => block.children.map((child) => child.path));
      expect([...paths].sort()).toEqual(group.children.map((child) => child.path).sort());
    }
  });

  it("gives Marketing four labelled clusters instead of twelve peers", () => {
    const marketing = NAV.filter(isGroup).find((group) => group.title === "Marketing")!;
    expect(childBlocks(marketing).map((block) => block.label)).toEqual(["Paid ads", "Sources and customers", "Messaging and offers", "Website"]);
  });
});

describe("module tab strips", () => {
  it("offer the Paid ads screens together, and nothing on a screen with no cluster", async () => {
    const { siblingTabs } = await import("./nav");
    const tabs = siblingTabs(NAV, "/marketing/meta-ads");
    expect(tabs?.label).toBe("Paid ads");
    expect(tabs?.items.map((item) => item.path)).toContain("/marketing/google-ads");
    expect(siblingTabs(NAV, "/revenue")).toBeNull();
    expect(siblingTabs(NAV, "/nowhere")).toBeNull();
  });
});

describe("the call desk", () => {
  it("shows the three calling screens as one sidebar entry, and as tabs on each", async () => {
    const { collapseCallDesk, siblingTabs, CALL_DESK_PATHS } = await import("./nav");
    const act = collapseCallDesk(sectionedNav(NAV)).find((s) => s.label === "Act")!;
    expect(act.items.map((i) => i.title)).toEqual(["Call desk", "Alerts"]);
    expect(act.items[0]).toMatchObject({ path: "/sales/cod-confirm" });
    for (const path of CALL_DESK_PATHS) expect(siblingTabs(NAV, path)?.items.map((i) => i.path)).toEqual([...CALL_DESK_PATHS]);
  });
  it("leaves a lone calling screen as it was", async () => {
    const { collapseCallDesk } = await import("./nav");
    const only = NAV.filter((i) => i.title !== "Sales calls" && i.title !== "Calling results");
    const act = collapseCallDesk(sectionedNav(only)).find((s) => s.label === "Act")!;
    expect(act.items.map((i) => i.title)).toEqual(["Confirm COD orders", "Alerts"]);
  });
});
