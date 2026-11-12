// Plain-language lines for the activity feed, built from the audit log's own rows.

type Json = unknown;

function field(value: Json, key: string): unknown {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>)[key] : undefined;
}

function text(value: Json, key: string, fallback = "someone"): string {
  const found = field(value, key);
  return typeof found === "string" && found.length > 0 ? found : fallback;
}

function list(value: Json, key: string): string {
  const found = field(value, key);
  return Array.isArray(found) && found.length > 0 ? found.filter((item) => typeof item === "string").join(", ") : "no roles";
}

function count(value: Json, key: string): number {
  const found = field(value, key);
  return typeof found === "number" ? found : 0;
}

export type AuditEntry = { action: string; before: Json; after: Json };

/** The actions the activity feed shows. */
export const ACTIVITY_ACTIONS = {
  prefixes: ["user.", "role.", "business.", "cost.", "expense."],
  exact: ["import.completed", "import.rolled_back"],
} as const;

export function describeAudit({ action, before, after }: AuditEntry): string {
  switch (action) {
    case "user.created":
      return `Created the account ${text(after, "email")} (${list(after, "roles")})`;
    case "user.roles_changed":
      return `Changed the roles of ${text(after, "email")}: ${list(before, "roles")} → ${list(after, "roles")}`;
    case "user.deactivated":
      return `Disabled the account ${text(after, "email")}`;
    case "user.activated":
      return `Re-enabled the account ${text(after, "email")}`;
    case "user.password_reset":
      return `Reset the password of ${text(after, "email")}`;
    case "user.password_changed":
      return "Changed their own password";
    case "user.two_step_enabled":
      return "Turned on two-step sign-in";
    case "user.two_step_disabled":
      return "Turned off two-step sign-in";
    case "user.two_step_reset":
      return `Reset two-step sign-in for ${text(after, "email")}`;
    case "user.recovery_codes_replaced":
      return "Replaced their recovery codes";
    case "user.recovery_code_used":
      return "Signed in with a recovery code";
    case "user.locked":
      return "Was paused for 15 minutes after too many wrong sign-in attempts";
    case "user.unlocked":
      return `Unlocked the account ${text(after, "email")}`;
    case "business.two_step_required":
      return field(after, "required") === true ? "Made two-step sign-in compulsory for everyone" : "Made two-step sign-in optional again";
    case "role.created":
      return `Created the role ${text(after, "name", "a role")}`;
    case "role.updated":
      return `Updated the role ${text(after, "name", "a role")}`;
    case "role.deleted":
      return `Deleted the role ${text(before, "name", "a role")}`;
    case "cost.set":
      return `Set the ${text(after, "subject", "cost")} to ${text(after, "amountText", "a new amount")} from ${text(after, "from", "a date")}`;
    case "cost.products_set": {
      const n = count(after, "count");
      return `Changed the product cost of ${n} SKU${n === 1 ? "" : "s"}`;
    }
    case "cost.removed":
      return `Removed a period of the ${text(before, "subject", "cost")} (${text(before, "amountText", "an amount")} from ${text(before, "from", "a date")})`;
    case "expense.created":
      return `Added the expense ${text(after, "text", "an expense")}`;
    case "expense.updated":
      return `Changed the expense ${text(before, "text", "an expense")} to ${text(after, "text", "a new amount")}`;
    case "expense.deleted":
      return `Deleted the expense ${text(before, "text", "an expense")}`;
    case "import.completed": {
      const rows = count(after, "created") + count(after, "updated");
      return `Finished an import (${rows} row${rows === 1 ? "" : "s"} stored)`;
    }
    case "import.rolled_back":
      return `Rolled back ${text(before, "fileName", "an import")}`;
    default:
      return action;
  }
}
