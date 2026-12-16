import { describe, expect, it } from "vitest";
import { ACTIVITY_ACTIONS, describeAudit } from "./audit-text";

const entry = (action: string, before: unknown = null, after: unknown = null) => describeAudit({ action, before, after });

describe("describeAudit", () => {
  it("describes account events", () => {
    expect(entry("user.created", null, { email: "priya@company.example", roles: ["Marketing", "Analyst"] })).toBe(
      "Created the account priya@company.example (Marketing, Analyst)",
    );
    expect(entry("user.roles_changed", { roles: ["Marketing"] }, { email: "priya@company.example", roles: ["Finance"] })).toBe(
      "Changed the roles of priya@company.example: Marketing → Finance",
    );
    expect(entry("user.deactivated", null, { email: "priya@company.example" })).toBe("Disabled the account priya@company.example");
    expect(entry("user.activated", null, { email: "priya@company.example" })).toBe("Re-enabled the account priya@company.example");
    expect(entry("user.password_reset", null, { email: "priya@company.example" })).toBe("Reset the password of priya@company.example");
    expect(entry("user.password_changed")).toBe("Changed their own password");
  });

  it("describes two-step and lockout events", () => {
    expect(entry("user.two_step_enabled")).toBe("Turned on two-step sign-in");
    expect(entry("user.two_step_disabled")).toBe("Turned off two-step sign-in");
    expect(entry("user.two_step_reset", null, { email: "priya@company.example" })).toBe("Reset two-step sign-in for priya@company.example");
    expect(entry("user.recovery_codes_replaced")).toBe("Replaced their recovery codes");
    expect(entry("user.recovery_code_used")).toBe("Signed in with a recovery code");
    expect(entry("user.locked")).toBe("Was paused for 15 minutes after too many wrong sign-in attempts");
    expect(entry("user.unlocked", null, { email: "priya@company.example" })).toBe("Unlocked the account priya@company.example");
    expect(entry("business.two_step_required", null, { required: true })).toBe("Made two-step sign-in compulsory for everyone");
    expect(entry("business.two_step_required", null, { required: false })).toBe("Made two-step sign-in optional again");
    expect(ACTIVITY_ACTIONS.prefixes).toContain("business.");
  });

  it("describes brand events", () => {
    expect(entry("brand.created", null, { name: "Brand A Pens", timezone: "Asia/Kolkata" })).toBe("Created the brand Brand A Pens");
    expect(entry("brand.created")).toBe("Created the brand a brand");
    expect(entry("user.added_to_brand", null, { email: "priya@company.example", roles: ["Marketing", "Analyst"] })).toBe("Gave the existing account priya@company.example access to this brand (Marketing, Analyst)");
  });

  it("describes connection events without ever naming a key", () => {
    expect(entry("connection.saved", null, { source: "shopify", account: "brand-b.myshopify.com", keyHint: "a1b2", replaced: false })).toBe("Saved the Shopify key for brand-b.myshopify.com (ends a1b2)");
    expect(entry("connection.saved", null, { source: "meta_ads", account: "1234567890", replaced: true })).toBe("Replaced the Meta Ads key for 1234567890");
    expect(entry("connection.schedule", null, { source: "meta_ads", account: "1234567890", autoSync: true, intervalMinutes: 60 })).toBe("Set Meta Ads (1234567890) to be read every hour");
    expect(entry("connection.schedule", null, { source: "meta_ads", account: "1234567890", autoSync: false, intervalMinutes: 60 })).toBe("Set Meta Ads (1234567890) to be read only when someone asks");
    expect(entry("connection.sync_requested", null, { source: "shopify", account: "x.myshopify.com" })).toBe("Asked for Shopify (x.myshopify.com) to be read now");
    expect(entry("connection.removed", { source: "shopify", account: "x.myshopify.com" }, null)).toBe("Removed the Shopify connection (x.myshopify.com)");
  });

  it("describes a source check", () => {
    expect(entry("check.recorded", null, { source: "shopify", from: "2026-09-17", to: "2026-11-13", verified: 4, mismatched: 0 })).toBe("Compared the dashboard with Shopify's own report for 2026-09-17 to 2026-11-13: 4 figures agree");
    expect(entry("check.recorded", null, { source: "shopify", from: "2026-10-01", to: "2026-10-31", verified: 3, mismatched: 1 })).toBe("Compared the dashboard with Shopify's own report for 2026-10-01 to 2026-10-31: 3 figures agree, 1 doesn't");
  });

  it("describes role events", () => {
    expect(entry("role.created", null, { name: "Team lead" })).toBe("Created the role Team lead");
    expect(entry("role.updated", { name: "Team lead" }, { name: "Team lead" })).toBe("Updated the role Team lead");
    expect(entry("role.deleted", { name: "Team lead" })).toBe("Deleted the role Team lead");
  });

  it("describes cost and expense changes", () => {
    expect(entry("cost.set", { subject: "product cost of PEN-1", amountText: "₹62 per unit" }, { subject: "product cost of PEN-1", amountText: "₹70 per unit", from: "1 Nov 2026" })).toBe(
      "Set the product cost of PEN-1 to ₹70 per unit from 1 Nov 2026",
    );
    expect(entry("cost.set", null, { subject: "packaging cost for everything", amountText: "₹12 per order", from: "the start" })).toBe("Set the packaging cost for everything to ₹12 per order from the start");
    expect(entry("cost.products_set", null, { count: 3 })).toBe("Changed the product cost of 3 SKUs");
    expect(entry("cost.products_set", null, { count: 1 })).toBe("Changed the product cost of 1 SKU");
    expect(entry("cost.removed", { subject: "product cost of PEN-1", amountText: "₹70 per unit", from: "1 Nov 2026" })).toBe(
      "Removed a period of the product cost of PEN-1 (₹70 per unit from 1 Nov 2026)",
    );
    expect(entry("expense.created", null, { text: "Rent, ₹45,000 a month" })).toBe("Added the expense Rent, ₹45,000 a month");
    expect(entry("expense.updated", { text: "Rent, ₹45,000 a month" }, { text: "Rent, ₹48,000 a month" })).toBe("Changed the expense Rent, ₹45,000 a month to Rent, ₹48,000 a month");
    expect(entry("expense.deleted", { text: "Photoshoot, ₹30,000" })).toBe("Deleted the expense Photoshoot, ₹30,000");
    expect(entry("cost.set")).toBe("Set the cost to a new amount from a date");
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
    expect(ACTIVITY_ACTIONS.prefixes).toEqual(["user.", "role.", "business.", "brand.", "connection.", "check.", "cost.", "expense."]);
    expect(ACTIVITY_ACTIONS.exact).toContain("import.completed");
  });
});
