// Plain-language lines for the activity feed, built from the audit log's own rows.
import { SPECS, intervalLabel, isConnectionSource } from "@/lib/connections/catalog";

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

/** The platform's name for a connection's audit entry. */
function platform(value: Json): string {
  const source = field(value, "source");
  return isConnectionSource(source) ? SPECS[source].label : "platform";
}

export type AuditEntry = { action: string; before: Json; after: Json; /** What the entry is about (an export's name, an import's id), when the wording needs it. */ entityId?: string };

/** The actions the activity feed shows. */
export const ACTIVITY_ACTIONS = {
  prefixes: ["user.", "role.", "business.", "brand.", "connection.", "check.", "cost.", "expense."],
  exact: ["import.completed", "import.rolled_back"],
} as const;

/** The fields of a business's settings that differ between two snapshots, as "name: A → B" pieces. */
function settingChanges(before: Json, after: Json): string[] {
  const labels: Record<string, string> = { name: "name", timezone: "time zone", financialYearStart: "financial year starts in" };
  return Object.entries(labels).flatMap(([key, label]) => {
    const was = field(before, key);
    const now = field(after, key);
    return was !== now ? [`${label} ${String(was ?? "?")} → ${String(now ?? "?")}`] : [];
  });
}

export function describeAudit({ action, before, after, entityId }: AuditEntry): string {
  switch (action) {
    case "user.created":
      return `Created the account ${text(after, "email")} (${list(after, "roles")})`;
    case "user.added_to_brand":
      return `Gave the existing account ${text(after, "email")} access to this brand (${list(after, "roles")})`;
    case "brand.created":
      return `Created the brand ${text(after, "name", "a brand")}`;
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
    case "connection.saved": {
      const replaced = field(after, "replaced") === true;
      const hint = text(after, "keyHint", "");
      return `${replaced ? "Replaced" : "Saved"} the ${platform(after)} key for ${text(after, "account", "an account")}${hint ? ` (ends ${hint})` : ""}`;
    }
    case "connection.schedule": {
      const how = field(after, "autoSync") === true ? `read ${intervalLabel(count(after, "intervalMinutes"))}` : "read only when someone asks";
      return `Set ${platform(after)} (${text(after, "account", "an account")}) to be ${how}`;
    }
    case "connection.sync_requested":
      return `Asked for ${platform(after)} (${text(after, "account", "an account")}) to be read now`;
    case "connection.removed":
      return `Removed the ${platform(before)} connection (${text(before, "account", "an account")})`;
    case "check.recorded": {
      const bad = count(after, "mismatched");
      const range = typeof field(after, "from") === "string" && typeof field(after, "to") === "string" ? ` for ${field(after, "from")} to ${field(after, "to")}` : "";
      return `Compared the dashboard with Shopify's own report${range}: ${count(after, "verified")} figure${count(after, "verified") === 1 ? "" : "s"} agree${count(after, "verified") === 1 ? "s" : ""}${bad > 0 ? `, ${bad} ${bad === 1 ? "doesn't" : "don't"}` : ""}`;
    }
    case "role.created":
      return `Created the role ${text(after, "name", "a role")}`;
    case "role.updated":
      return `Updated the role ${text(after, "name", "a role")}`;
    case "role.deleted":
      return `Deleted the role ${text(before, "name", "a role")}`;
    case "business.settings_changed": {
      const changes = settingChanges(before, after);
      return changes.length > 0 ? `Changed the business settings: ${changes.join("; ")}` : "Changed the business settings";
    }
    case "export.downloaded": {
      const format = text(after, "format", "a file").toUpperCase();
      const period = typeof field(after, "from") === "string" && typeof field(after, "to") === "string" ? ` for ${field(after, "from")} to ${field(after, "to")}` : "";
      return `Downloaded ${entityId ?? "an export"} as ${format}${period}${field(after, "sampleData") === true ? " (it included sample data)" : ""}`;
    }
    case "report.downloaded": {
      const title = text(after, "title", "a report");
      const period = typeof field(after, "from") === "string" && typeof field(after, "to") === "string" ? ` for ${field(after, "from")} to ${field(after, "to")}` : "";
      const sheets = typeof field(after, "sheets") === "number" ? ` (${field(after, "sheets")} sheet${field(after, "sheets") === 1 ? "" : "s"})` : "";
      return `Downloaded the ${title}${period}${sheets}${field(after, "sampleData") === true ? ", including sample data" : ""}`;
    }
    case "import.upload_started":
      return `Started uploading ${text(after, "fileName", "a file")} (${text(after, "source", "a source")}, ${text(after, "reportType", "a report").replace(/_/g, " ")})`;
    case "import.validation_requested":
      return "Asked for a file to be checked";
    case "import.confirmed":
      return `Confirmed an import (${count(after, "validRows")} valid row${count(after, "validRows") === 1 ? "" : "s"})`;
    case "import.cancelled":
      return `Cancelled the upload of ${text(before, "fileName", "a file")}`;
    case "cost.set":
      return `Set the ${text(after, "subject", "cost")} to ${text(after, "amountText", "a new amount")} from ${text(after, "from", "a date")}`;
    case "cost.products_set": {
      const n = count(after, "count");
      return `Changed the product cost of ${n} SKU${n === 1 ? "" : "s"}`;
    }
    case "cost.monthly_set": {
      const changes = after && typeof after === "object" && "changes" in after && after.changes && typeof after.changes === "object" ? Object.keys(after.changes).length : 0;
      return `Changed ${changes} bill line${changes === 1 ? "" : "s"} for ${text(after, "month", "a month")}`;
    }
    case "plan.monthly_set": {
      const changes = after && typeof after === "object" && "changes" in after && after.changes && typeof after.changes === "object" ? Object.keys(after.changes).length : 0;
      return `Changed the plan for ${changes} month${changes === 1 ? "" : "s"}`;
    }
    case "cost.removed":
      return `Removed a period of the ${text(before, "subject", "cost")} (${text(before, "amountText", "an amount")} from ${text(before, "from", "a date")})`;
    case "alert_rule.set": {
      const was = text(before, "amount", "");
      const rule = text(after, "rule", "an alert");
      return was ? `Changed the alert "${rule}" from ${was} to ${text(after, "amount", "a new amount")}` : `Set the alert "${rule}" to ${text(after, "amount", "an amount")}`;
    }
    case "alert_rule.removed":
      return `Removed the alert "${text(before, "rule", "an alert")}" (it was ${text(before, "amount", "set")})`;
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
