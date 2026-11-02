import { describe, expect, it } from "vitest";
import { allModules, isGroup, visibleNav } from "@/lib/nav";
import { ALL_PERMISSIONS, isPermissionKey, resolvePermissions, type Access } from "./permissions";
import { accessFor, canOpen, hasExplicitRule } from "./routes";

function keysOf(access: Access | undefined): string[] {
  if (access === undefined) return [];
  return typeof access === "string" ? [access] : [...access.anyOf];
}

describe("screen access rules", () => {
  it("cover every screen in the navigation explicitly, so none relies on the admin-only fallback", () => {
    const missing = allModules()
      .map((screen) => screen.path)
      .filter((path) => !hasExplicitRule(path));
    expect(missing).toEqual([]);
  });

  it("only ever name real permissions", () => {
    for (const screen of allModules()) {
      for (const key of keysOf(accessFor(screen.path))) expect(isPermissionKey(key)).toBe(true);
    }
  });

  it("leaves the Overview open to everyone and nothing else", () => {
    expect(accessFor("/")).toBeUndefined();
    const open = allModules().filter((screen) => accessFor(screen.path) === undefined);
    expect(open.map((screen) => screen.path)).toEqual(["/"]);
  });

  it("matches a screen's sub-paths but not look-alikes", () => {
    expect(accessFor("/marketing/meta-ads")).toBe("view.marketing");
    expect(accessFor("/marketing")).toBe("view.marketing");
    expect(accessFor("/marketingx")).toBe("admin.users");
    expect(accessFor("/data/import-center")).toEqual(accessFor("/data/import-history"));
  });

  it("falls back to admin-only for a path nobody wrote a rule for", () => {
    expect(hasExplicitRule("/brand-new-screen")).toBe(false);
    expect(accessFor("/brand-new-screen")).toBe("admin.users");
    expect(canOpen(resolvePermissions(["Marketing"]), "/brand-new-screen")).toBe(false);
    expect(canOpen(resolvePermissions(["Admin"]), "/brand-new-screen")).toBe(true);
  });
});

describe("the navigation each role sees", () => {
  const pathsFor = (roles: string[]) =>
    visibleNav(resolvePermissions(roles)).flatMap((item) => (isGroup(item) ? item.children.map((child) => child.path) : [item.path]));

  it("shows an Owner every screen", () => {
    expect(pathsFor(["Owner"]).sort()).toEqual(allModules().map((screen) => screen.path).sort());
  });

  it("shows someone with no roles only the Overview", () => {
    expect(pathsFor([])).toEqual(["/"]);
  });

  it("shows Marketing its own screens and not margins, payments or settings", () => {
    const paths = pathsFor(["Marketing"]);
    expect(paths).toContain("/marketing/meta-ads");
    expect(paths).toContain("/revenue");
    expect(paths).toContain("/data/import-center");
    expect(paths.some((path) => path.startsWith("/profitability"))).toBe(false);
    expect(paths.some((path) => path.startsWith("/payments"))).toBe(false);
    expect(paths.some((path) => path.startsWith("/settings"))).toBe(false);
  });

  it("shows Analyst every dashboard but no Import Center and no settings", () => {
    const paths = pathsFor(["Analyst"]);
    expect(paths).toContain("/profitability/pnl");
    expect(paths).toContain("/data/data-quality");
    expect(paths).not.toContain("/data/import-center");
    expect(paths).not.toContain("/data/import-history");
    expect(paths.some((path) => path.startsWith("/settings"))).toBe(false);
  });

  it("drops a group once none of its screens are open", () => {
    const titles = visibleNav(resolvePermissions(["Warehouse"])).map((item) => item.title);
    expect(titles).not.toContain("Marketing");
    expect(titles).not.toContain("Payments");
    expect(titles).not.toContain("Settings");
    expect(titles).toContain("Inventory");
  });

  it("only offers settings to people who can manage accounts", () => {
    const withAdmin = new Set(ALL_PERMISSIONS);
    expect(pathsFor(["Admin"])).toContain("/settings/users");
    expect(canOpen(withAdmin, "/settings/roles")).toBe(true);
    expect(canOpen(resolvePermissions(["Finance"]), "/settings/users")).toBe(false);
  });
});
