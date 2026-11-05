import { describe, expect, it } from "vitest";
import { ACTIVITY_ACTIONS, describeAudit } from "./audit-text";

const entry = (action: string, before: unknown = null, after: unknown = null) => describeAudit({ action, before, after });

describe("describeAudit", () => {
  it("describes account events", () => {
    expect(entry("user.created", null, { email: "priya@luxor.example", roles: ["Marketing", "Analyst"] })).toBe(
      "Created the account priya@luxor.example (Marketing, Analyst)",
    );
    expect(entry("user.roles_changed", { roles: ["Marketing"] }, { email: "priya@luxor.example", roles: ["Finance"] })).toBe(
      "Changed the roles of priya@luxor.example: Marketing → Finance",
    );
    expect(entry("user.deactivated", null, { email: "priya@luxor.example" })).toBe("Disabled the account priya@luxor.example");
    expect(entry("user.activated", null, { email: "priya@luxor.example" })).toBe("Re-enabled the account priya@luxor.example");
    expect(entry("user.password_reset", null, { email: "priya@luxor.example" })).toBe("Reset the password of priya@luxor.example");
    expect(entry("user.password_changed")).toBe("Changed their own password");
  });

  it("describes two-step and lockout events", () => {
    expect(entry("user.two_step_enabled")).toBe("Turned on two-step sign-in");
    expect(entry("user.two_step_disabled")).toBe("Turned off two-step sign-in");
    expect(entry("user.two_step_reset", null, { email: "priya@luxor.example" })).toBe("Reset two-step sign-in for priya@luxor.example");
    expect(entry("user.recovery_codes_replaced")).toBe("Replaced their recovery codes");
    expect(entry("user.recovery_code_used")).toBe("Signed in with a recovery code");
    expect(entry("user.locked")).toBe("Was paused for 15 minutes after too many wrong sign-in attempts");
    expect(entry("user.unlocked", null, { email: "priya@luxor.example" })).toBe("Unlocked the account priya@luxor.example");
    expect(entry("business.two_step_required", null, { required: true })).toBe("Made two-step sign-in compulsory for everyone");
    expect(entry("business.two_step_required", null, { required: false })).toBe("Made two-step sign-in optional again");
    expect(ACTIVITY_ACTIONS.prefixes).toContain("business.");
  });

  it("describes role events", () => {
    expect(entry("role.created", null, { name: "Team lead" })).toBe("Created the role Team lead");
    expect(entry("role.updated", { name: "Team lead" }, { name: "Team lead" })).toBe("Updated the role Team lead");
    expect(entry("role.deleted", { name: "Team lead" })).toBe("Deleted the role Team lead");
  });

  it("describes import events", () => {
    expect(entry("import.completed", null, { created: 6, updated: 0, skipped: 0 })).toBe("Finished an import (6 rows stored)");
    expect(entry("import.completed", null, { created: 1, updated: 0 })).toBe("Finished an import (1 row stored)");
    expect(entry("import.rolled_back", { fileName: "orders.csv" })).toBe("Rolled back orders.csv");
  });

  it("copes with missing or odd details instead of throwing", () => {
    expect(entry("user.created", null, null)).toBe("Created the account someone (no roles)");
    expect(entry("user.created", null, { email: 7, roles: "Marketing" })).toBe("Created the account someone (no roles)");
    expect(entry("role.deleted", [1, 2, 3])).toBe("Deleted the role a role");
    expect(entry("import.rolled_back")).toBe("Rolled back an import");
  });

  it("falls back to the action name for anything it doesn't know", () => {
    expect(entry("something.new")).toBe("something.new");
  });

  it("lists exactly the actions the feed shows", () => {
    expect(ACTIVITY_ACTIONS.prefixes).toEqual(["user.", "role.", "business."]);
    expect(ACTIVITY_ACTIONS.exact).toContain("import.completed");
  });
});
