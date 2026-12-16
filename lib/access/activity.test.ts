import { describe, expect, it } from "vitest";
import { ACTIVITY_KINDS, isActivityKind, parseActivityFilter } from "./activity";
import { describeAudit } from "./audit-text";

describe("reading the activity filters from the address", () => {
  it("defaults to everything, anyone, no dates, the first page", () => {
    expect(parseActivityFilter({})).toEqual({ kind: "all", userId: null, range: null, q: "", page: 1 });
  });

  it("reads each filter", () => {
    expect(parseActivityFilter({ kind: "costs", person: "u1", from: "2026-10-01", to: "2026-10-31", q: " rent ", page: "3" })).toEqual({
      kind: "costs",
      userId: "u1",
      range: { from: "2026-10-01", to: "2026-10-31" },
      q: "rent",
      page: 3,
    });
  });

  it("ignores what isn't valid rather than failing on it", () => {
    expect(parseActivityFilter({ kind: "everything-else", from: "2026-13-01", to: "2026-10-31", page: "-4" })).toEqual({ kind: "all", userId: null, range: null, q: "", page: 1 });
    // One end alone, or backwards, is no range.
    expect(parseActivityFilter({ from: "2026-10-01" }).range).toBeNull();
    expect(parseActivityFilter({ from: "2026-10-31", to: "2026-10-01" }).range).toBeNull();
    expect(parseActivityFilter({ page: "2.5" }).page).toBe(1);
    expect(parseActivityFilter({ q: "x".repeat(200) }).q).toHaveLength(80);
    expect(parseActivityFilter({ kind: ["costs", "imports"] }).kind).toBe("all");
  });

  it("knows its kinds", () => {
    expect(ACTIVITY_KINDS.map((kind) => kind.key)).toEqual(["all", "access", "settings", "imports", "costs", "alerts", "downloads"]);
    expect(isActivityKind("costs")).toBe(true);
    expect(isActivityKind("nope")).toBe(false);
    expect(isActivityKind(undefined)).toBe(false);
  });
});

describe("the wording of the entries the full log adds", () => {
  const entry = (action: string, before: unknown = null, after: unknown = null, entityId?: string) => describeAudit({ action, before, after, entityId });

  it("says what changed in the business's settings", () => {
    expect(entry("business.settings_changed", { name: "Company", timezone: "UTC", financialYearStart: "January" }, { name: "Your Company", timezone: "Asia/Kolkata", financialYearStart: "April" })).toBe(
      "Changed the business settings: name Company → Your Company; time zone UTC → Asia/Kolkata; financial year starts in January → April",
    );
    expect(entry("business.settings_changed", { name: "A", timezone: "UTC", financialYearStart: "April" }, { name: "A", timezone: "Asia/Kolkata", financialYearStart: "April" })).toBe(
      "Changed the business settings: time zone UTC → Asia/Kolkata",
    );
    expect(entry("business.settings_changed")).toBe("Changed the business settings");
  });

  it("names a download, its format and its dates", () => {
    expect(entry("export.downloaded", null, { format: "csv", from: "2026-10-01", to: "2026-10-31", rows: 31, sampleData: false }, "revenue-daily")).toBe("Downloaded revenue-daily as CSV for 2026-10-01 to 2026-10-31");
    expect(entry("export.downloaded", null, { format: "xlsx", sampleData: true }, "pnl")).toBe("Downloaded pnl as XLSX (it included sample data)");
    expect(entry("export.downloaded")).toBe("Downloaded an export as A FILE");
  });

  it("says which alert threshold was set, changed or removed", () => {
    expect(entry("alert_rule.set", null, { rule: "Payment success rate falls below", amount: "90%" })).toBe('Set the alert "Payment success rate falls below" to 90%');
    expect(entry("alert_rule.set", { rule: "Payment success rate falls below", amount: "85%" }, { rule: "Payment success rate falls below", amount: "90%" })).toBe(
      'Changed the alert "Payment success rate falls below" from 85% to 90%',
    );
    expect(entry("alert_rule.removed", { rule: "RTO rate goes above", amount: "15%" })).toBe('Removed the alert "RTO rate goes above" (it was 15%)');
    expect(entry("alert_rule.removed")).toBe('Removed the alert "an alert" (it was set)');
  });

  it("describes the steps of an import", () => {
    expect(entry("import.upload_started", null, { fileName: "orders.csv", source: "shopify", reportType: "orders" })).toBe("Started uploading orders.csv (shopify, orders)");
    expect(entry("import.upload_started", null, { fileName: "s.csv", source: "prozo", reportType: "delivery_status" })).toBe("Started uploading s.csv (prozo, delivery status)");
    expect(entry("import.validation_requested")).toBe("Asked for a file to be checked");
    expect(entry("import.confirmed", null, { validRows: 1 })).toBe("Confirmed an import (1 valid row)");
    expect(entry("import.confirmed", null, { validRows: 12 })).toBe("Confirmed an import (12 valid rows)");
    expect(entry("import.cancelled", { fileName: "orders.csv" })).toBe("Cancelled the upload of orders.csv");
  });
});
