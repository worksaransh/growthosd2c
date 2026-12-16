import { describe, expect, it } from "vitest";
import { resolvePermissions } from "./permissions";
import {
  canActOn,
  canChangeRoles,
  canDisable,
  canGrantOwner,
  canManageAccounts,
  checkAccessRemains,
  normalizeEmail,
  validateDisplayName,
  validateEmail,
  validateRoleDescription,
  validateRoleName,
  validateRoleSelection,
  type AccountState,
  type Actor,
} from "./rules";

function actor(id: string, roles: string[]): Actor {
  return { id, roles, permissions: resolvePermissions(roles) };
}

const owner = actor("o1", ["Owner"]);
const admin = actor("a1", ["Admin"]);
const marketer = actor("m1", ["Marketing"]);

describe("who may act on an account", () => {
  it("needs the permission to manage accounts at all", () => {
    expect(canManageAccounts(owner).ok).toBe(true);
    expect(canManageAccounts(admin).ok).toBe(true);
    expect(canManageAccounts(marketer)).toEqual({ ok: false, reason: "Your role can't manage accounts." });
  });

  it("lets an Admin change anyone but an Owner", () => {
    expect(canActOn(admin, { roles: ["Marketing"] }).ok).toBe(true);
    expect(canActOn(admin, { roles: ["Admin"] }).ok).toBe(true);
    expect(canActOn(admin, { roles: ["Owner", "Marketing"] })).toEqual({ ok: false, reason: "Only an Owner can change an Owner's account." });
  });

  it("lets an Owner change anyone", () => {
    expect(canActOn(owner, { roles: ["Owner"] }).ok).toBe(true);
  });

  it("refuses everything to someone who can't manage accounts", () => {
    expect(canActOn(marketer, { roles: ["Analyst"] }).ok).toBe(false);
  });
});

describe("who may give out which roles", () => {
  it("keeps the Owner role in Owners' hands", () => {
    expect(canChangeRoles(admin, ["Marketing"], ["Marketing", "Owner"]).ok).toBe(false);
    expect(canChangeRoles(admin, ["Owner"], ["Marketing"]).ok).toBe(false);
    expect(canChangeRoles(owner, ["Marketing"], ["Marketing", "Owner"]).ok).toBe(true);
    expect(canChangeRoles(owner, ["Owner"], ["Admin"]).ok).toBe(true);
  });

  it("lets an Admin hand out every other role", () => {
    expect(canChangeRoles(admin, ["Marketing"], ["Finance", "Admin"]).ok).toBe(true);
  });

  it("is fine with roles being left as they were", () => {
    expect(canChangeRoles(admin, ["Owner"], ["Owner"]).ok).toBe(true);
  });
});

describe("giving Owner to an account", () => {
  const temporary = { mustChangePassword: true };
  const chosen = { mustChangePassword: false };

  it("waits until its holder has chosen their own password", () => {
    const result = canGrantOwner(["Marketing"], ["Marketing", "Owner"], temporary);
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.reason).toMatch(/temporary password/);
  });

  it("goes ahead once they have", () => {
    expect(canGrantOwner(["Marketing"], ["Marketing", "Owner"], chosen).ok).toBe(true);
  });

  it("only cares about gaining Owner, not about keeping it or giving up other roles", () => {
    expect(canGrantOwner(["Owner"], ["Owner", "Finance"], temporary).ok).toBe(true);
    expect(canGrantOwner(["Owner", "Finance"], ["Finance"], temporary).ok).toBe(true);
    expect(canGrantOwner(["Marketing"], ["Finance"], temporary).ok).toBe(true);
  });
});

describe("disabling your own account", () => {
  it("is refused", () => {
    expect(canDisable(owner, { id: "o1" }).ok).toBe(false);
    expect(canDisable(owner, { id: "m1" }).ok).toBe(true);
  });
});

describe("never locking everyone out", () => {
  const roster: AccountState[] = [
    { id: "o1", isActive: true, roles: ["Owner"] },
    { id: "a1", isActive: true, roles: ["Admin"] },
    { id: "m1", isActive: true, roles: ["Marketing"] },
  ];

  it("refuses to disable the only active Owner", () => {
    const check = checkAccessRemains(roster, [], { kind: "account", id: "o1", isActive: false });
    expect(check).toEqual({ ok: false, reason: "There must always be at least one active Owner." });
  });

  it("refuses to take the Owner role off the only Owner", () => {
    expect(checkAccessRemains(roster, [], { kind: "account", id: "o1", roles: ["Admin"] }).ok).toBe(false);
  });

  it("allows it once there is a second active Owner", () => {
    const two = [...roster, { id: "o2", isActive: true, roles: ["Owner"] }];
    expect(checkAccessRemains(two, [], { kind: "account", id: "o1", isActive: false }).ok).toBe(true);
  });

  it("doesn't count a disabled Owner", () => {
    const two = [...roster, { id: "o2", isActive: false, roles: ["Owner"] }];
    expect(checkAccessRemains(two, [], { kind: "account", id: "o1", isActive: false }).ok).toBe(false);
  });

  it("is fine with changes that leave an Owner in place", () => {
    expect(checkAccessRemains(roster, [], { kind: "account", id: "m1", roles: ["Finance"] }).ok).toBe(true);
    expect(checkAccessRemains(roster, [], { kind: "account", id: "a1", isActive: false }).ok).toBe(true);
  });

  it("insists that someone can still manage accounts, even with no Owner left to cover it", () => {
    const noOwner: AccountState[] = [
      { id: "o1", isActive: false, roles: ["Owner"] },
      { id: "a1", isActive: true, roles: ["Admin"] },
    ];
    expect(checkAccessRemains(noOwner, [], { kind: "account", id: "a1", isActive: false })).toEqual({
      ok: false,
      reason: "At least one active account must be able to manage accounts and roles.",
    });
  });

  it("lets a custom role lose account management while an Owner still has it", () => {
    const custom = [{ name: "Team lead", permissions: ["admin.users", "view.orders"] }];
    const accounts: AccountState[] = [
      { id: "o1", isActive: true, roles: ["Owner"] },
      { id: "l1", isActive: true, roles: ["Team lead"] },
    ];
    expect(checkAccessRemains(accounts, custom, { kind: "role", name: "Team lead", permissions: ["view.orders"] }).ok).toBe(true);
  });

  it("only objects to making things worse", () => {
    const broken: AccountState[] = [{ id: "m1", isActive: true, roles: ["Marketing"] }];
    expect(checkAccessRemains(broken, [], { kind: "account", id: "m1", roles: ["Finance"] }).ok).toBe(true);
  });

  it("refuses to delete or trim a custom role that is the only source of account management", () => {
    const custom = [{ name: "Team lead", permissions: ["admin.users"] }];
    const accounts: AccountState[] = [
      { id: "a0", isActive: false, roles: ["Owner"] },
      { id: "l1", isActive: true, roles: ["Team lead"] },
    ];
    const reason = "At least one active account must be able to manage accounts and roles.";
    expect(checkAccessRemains(accounts, custom, { kind: "role", name: "Team lead", permissions: null })).toEqual({ ok: false, reason });
    expect(checkAccessRemains(accounts, custom, { kind: "role", name: "Team lead", permissions: ["view.orders"] })).toEqual({ ok: false, reason });
  });
});

describe("input checks", () => {
  it("normalises emails", () => {
    expect(normalizeEmail("  Priya@Company.Example ")).toBe("priya@company.example");
  });

  it("accepts ordinary and local-style addresses", () => {
    expect(validateEmail("priya@example.com")).toBeNull();
    expect(validateEmail("someone@d2c.local")).toBeNull();
  });

  it("rejects things that aren't addresses", () => {
    expect(validateEmail("")).toBe("Enter an email address.");
    expect(validateEmail("priya")).toMatch(/doesn't look like/);
    expect(validateEmail("priya@company")).toMatch(/doesn't look like/);
    expect(validateEmail("pri ya@company.com")).toMatch(/doesn't look like/);
    expect(validateEmail(`${"a".repeat(250)}@x.com`)).toMatch(/doesn't look like/);
  });

  it("limits the display name", () => {
    expect(validateDisplayName("")).toBeNull();
    expect(validateDisplayName("Priya Nair")).toBeNull();
    expect(validateDisplayName("x".repeat(81))).toMatch(/under 80/);
  });

  it("checks role names", () => {
    expect(validateRoleName("Team lead")).toBeNull();
    expect(validateRoleName("Sales & CX")).toBeNull();
    expect(validateRoleName("A")).toMatch(/2 to 40/);
    expect(validateRoleName("x".repeat(41))).toMatch(/2 to 40/);
    expect(validateRoleName("<script>")).toMatch(/letters, numbers/);
    expect(validateRoleName("owner")).toMatch(/built-in/);
    expect(validateRoleName(" Marketing ")).toMatch(/built-in/);
  });

  it("limits role descriptions", () => {
    expect(validateRoleDescription("Handles the weekly reports.")).toBeNull();
    expect(validateRoleDescription("x".repeat(201))).toMatch(/under 200/);
  });

  it("wants at least one real role, each once", () => {
    const names = ["Owner", "Marketing", "Intern"];
    expect(validateRoleSelection(["Marketing"], names)).toBeNull();
    expect(validateRoleSelection([], names)).toBe("Choose at least one role.");
    expect(validateRoleSelection(["Marketing", "Marketing"], names)).toMatch(/only be chosen once/);
    expect(validateRoleSelection(["Ghost"], names)).toBe('There is no role called "Ghost".');
  });
});
