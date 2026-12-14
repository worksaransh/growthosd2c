import { describe, expect, it } from "vitest";
import {
  ALL_PERMISSIONS,
  ANY_IMPORT,
  BUILT_IN_ROLES,
  PERMISSIONS,
  PERMISSION_GROUPS,
  builtInRole,
  canImportSource,
  cleanPermissions,
  hasAccess,
  importableSources,
  isBuiltInRoleName,
  isOwner,
  isPermissionKey,
  resolvePermissions,
} from "./permissions";

describe("the permission catalog", () => {
  it("has unique keys, each with a label, a description and a known group", () => {
    expect(new Set(ALL_PERMISSIONS).size).toBe(ALL_PERMISSIONS.length);
    for (const permission of PERMISSIONS) {
      expect(permission.label.length).toBeGreaterThan(0);
      expect(permission.description.length).toBeGreaterThan(0);
      expect(PERMISSION_GROUPS).toContain(permission.group);
    }
  });

  it("recognises its own keys and nothing else", () => {
    expect(isPermissionKey("view.revenue")).toBe(true);
    expect(isPermissionKey("view.everything")).toBe(false);
    expect(isPermissionKey(42)).toBe(false);
  });

  it("drops unknown and repeated keys when cleaning", () => {
    expect(cleanPermissions(["view.orders", "nope", "view.orders", 7, "admin.users"])).toEqual(["view.orders", "admin.users"]);
  });
});

describe("built-in roles", () => {
  it("are the eight the database is seeded with", () => {
    expect(BUILT_IN_ROLES.map((role) => role.name)).toEqual(["Owner", "Admin", "Marketing", "Operations", "Warehouse", "Finance", "Sales", "Analyst"]);
  });

  it("only grant real permissions", () => {
    for (const role of BUILT_IN_ROLES) {
      expect(role.description.length).toBeGreaterThan(0);
      for (const key of role.permissions) expect(isPermissionKey(key)).toBe(true);
    }
  });

  it("give Owner and Admin everything", () => {
    expect([...builtInRole("Owner")!.permissions].sort()).toEqual([...ALL_PERMISSIONS].sort());
    expect([...builtInRole("Admin")!.permissions].sort()).toEqual([...ALL_PERMISSIONS].sort());
  });

  it("keep account management to Owner and Admin", () => {
    for (const role of BUILT_IN_ROLES) {
      expect(role.permissions.includes("admin.users")).toBe(role.name === "Owner" || role.name === "Admin");
    }
  });

  it("make Analyst read-only: every dashboard, no imports, no administration", () => {
    const analyst = builtInRole("Analyst")!.permissions;
    expect(analyst.every((key) => key.startsWith("view."))).toBe(true);
    expect(analyst.length).toBe(ALL_PERMISSIONS.filter((key) => key.startsWith("view.")).length);
  });

  it("keep margins and payments away from Marketing and Operations", () => {
    for (const name of ["Marketing", "Operations", "Warehouse"]) {
      const granted = builtInRole(name)!.permissions;
      expect(granted).not.toContain("view.profitability");
      expect(granted).not.toContain("view.payments");
    }
  });

  it("let only Owner, Admin and Finance edit costs", () => {
    for (const role of BUILT_IN_ROLES) {
      expect(role.permissions.includes("manage.costs"), role.name).toBe(["Owner", "Admin", "Finance"].includes(role.name));
    }
  });

  it("let only Owner and Admin set alert thresholds", () => {
    for (const role of BUILT_IN_ROLES) {
      expect(role.permissions.includes("manage.alerts"), role.name).toBe(["Owner", "Admin"].includes(role.name));
    }
  });

  it("match names regardless of case", () => {
    expect(isBuiltInRoleName("owner")).toBe(true);
    expect(isBuiltInRoleName("  MARKETING ")).toBe(true);
    expect(isBuiltInRoleName("Interns")).toBe(false);
  });
});

describe("resolvePermissions", () => {
  it("is the union of the roles' permissions", () => {
    const granted = resolvePermissions(["Marketing", "Finance"]);
    expect(granted.has("view.marketing")).toBe(true);
    expect(granted.has("view.profitability")).toBe(true);
    expect(granted.has("import.meta_ads")).toBe(true);
    expect(granted.has("import.payu")).toBe(true);
    expect(granted.has("view.inventory")).toBe(false);
  });

  it("reads custom roles from what is stored, ignoring keys it doesn't know", () => {
    const custom = [{ name: "Intern", permissions: ["view.orders", "view.mystery", "import.other"] }];
    const granted = resolvePermissions(["Intern"], custom);
    expect([...granted].sort()).toEqual(["import.other", "view.orders"]);
  });

  it("gives nothing for an unknown role, or no roles", () => {
    expect(resolvePermissions(["Ghost"]).size).toBe(0);
    expect(resolvePermissions([]).size).toBe(0);
  });

  it("lets a built-in name win over a stored row of the same name", () => {
    const sneaky = [{ name: "Warehouse", permissions: ["admin.users", "view.profitability"] }];
    const granted = resolvePermissions(["Warehouse"], sneaky);
    expect(granted.has("admin.users")).toBe(false);
    expect(granted.has("view.profitability")).toBe(false);
  });

  it("combines built-in and custom roles", () => {
    const granted = resolvePermissions(["Warehouse", "Intern"], [{ name: "Intern", permissions: ["view.alerts"] }]);
    expect(granted.has("view.inventory")).toBe(true);
    expect(granted.has("view.alerts")).toBe(true);
  });

  it("knows who is an Owner", () => {
    expect(isOwner(["Marketing", "Owner"])).toBe(true);
    expect(isOwner(["Admin"])).toBe(false);
  });
});

describe("hasAccess", () => {
  const granted = resolvePermissions(["Operations"]);

  it("lets everyone into a screen with no requirement", () => {
    expect(hasAccess(new Set(), undefined)).toBe(true);
  });

  it("checks a single permission", () => {
    expect(hasAccess(granted, "view.operations")).toBe(true);
    expect(hasAccess(granted, "view.payments")).toBe(false);
  });

  it("accepts any of several", () => {
    expect(hasAccess(granted, { anyOf: ["view.payments", "view.inventory"] })).toBe(true);
    expect(hasAccess(granted, { anyOf: ["view.payments", "view.profitability"] })).toBe(false);
    expect(hasAccess(granted, { anyOf: [] })).toBe(false);
  });
});

describe("imports are granted per source", () => {
  it("maps each source the import engine knows to its own permission", () => {
    const everything = new Set(ALL_PERMISSIONS);
    for (const source of ["shopify", "meta_ads", "google_ads", "prozo", "payu", "custom"]) {
      expect(canImportSource(everything, source)).toBe(true);
      expect(canImportSource(new Set(), source)).toBe(false);
    }
  });

  it("refuses sources it has never heard of, even for an Owner", () => {
    expect(canImportSource(new Set(ALL_PERMISSIONS), "stripe")).toBe(false);
    expect(canImportSource(new Set(ALL_PERMISSIONS), "__proto__")).toBe(false);
  });

  it("lists what a role can import", () => {
    expect(importableSources(resolvePermissions(["Marketing"]))).toEqual(["meta_ads", "google_ads"]);
    expect(importableSources(resolvePermissions(["Analyst"]))).toEqual([]);
    expect(importableSources(resolvePermissions(["Finance"]))).toEqual(["payu"]);
  });

  it("opens the Import Center to anyone who can import something", () => {
    expect(hasAccess(resolvePermissions(["Warehouse"]), ANY_IMPORT)).toBe(true);
    expect(hasAccess(resolvePermissions(["Analyst"]), ANY_IMPORT)).toBe(false);
  });
});
