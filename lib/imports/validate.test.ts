import { describe, expect, it } from "vitest";
import { CAMPAIGN_DEF, ORDERS_DEF } from "@/tests/fixtures/definitions";
import type { ImportDefinition } from "./types";
import { ValidationRun, compileValidator, duplicateKey, looksLikeSummaryRow, IssueTally } from "./validate";

const HEADERS = ["Name", "Created at", "Lineitem quantity", "Lineitem price", "Lineitem sku", "Paid"];
const COLUMN_MAP = {
  order_id: "Name",
  created_at: "Created at",
  quantity: "Lineitem quantity",
  unit_price: "Lineitem price",
  sku: "Lineitem sku",
  paid: "Paid",
  total: null,
  financial_status: null,
};

const ctx = {
  def: ORDERS_DEF,
  headers: HEADERS,
  columnMap: COLUMN_MAP,
  options: { dateOrders: { created_at: "YMD" as const } },
  timeZone: "Asia/Kolkata",
};

const GOOD = ["#1001", "2026-09-01 14:23:45 +0530", "2", "₹12.50", "PEN-BLU", "true"];

describe("compileValidator", () => {
  const validate = compileValidator(ctx);

  it("types a good row", () => {
    const outcome = validate(GOOD);
    expect(outcome.kind).toBe("row");
    if (outcome.kind !== "row") return;
    expect(outcome.issues).toEqual([]);
    expect(outcome.record).toMatchObject({ order_id: "#1001", quantity: 2, unit_price: 12.5, sku: "PEN-BLU", paid: true });
    expect(outcome.record.created_at).toMatchObject({ date: "2026-09-01" });
  });

  it("reports blank rows and totals rows without calling them data", () => {
    expect(validate(["", " ", "", "", "", ""]).kind).toBe("blank");
    expect(validate(["Total", "", "", "", "", ""]).kind).toBe("summary");
    expect(validate(["Results from 12 campaigns", "", "5", "", "", ""]).kind).toBe("summary");
  });

  it("flags a missing required field as an error", () => {
    const outcome = validate(["", "2026-09-01", "2", "10", "X", "true"]);
    expect(outcome.kind === "row" && outcome.issues).toEqual([
      { code: "required_missing", severity: "error", field: "order_id", message: "Order ID is required" },
    ]);
  });

  it("flags unreadable numbers, dates and booleans, keeping the offending value", () => {
    const outcome = validate(["#1", "31/02/2026", "two", "10", "X", "maybe"]);
    if (outcome.kind !== "row") throw new Error("expected a row");
    const byCode = Object.fromEntries(outcome.issues.map((issue) => [issue.field, issue]));
    expect(byCode.created_at).toMatchObject({ code: "invalid_date", severity: "error", value: "31/02/2026" });
    expect(byCode.quantity).toMatchObject({ code: "invalid_number", value: "two" });
    expect(byCode.paid).toMatchObject({ code: "invalid_boolean", value: "maybe" });
  });

  it("rejects a fractional quantity", () => {
    const outcome = validate(["#1", "2026-09-01", "2.5", "10", "X", "true"]);
    expect(outcome.kind === "row" && outcome.issues[0]).toMatchObject({ code: "invalid_integer", field: "quantity" });
  });

  it("warns, but doesn't reject, on a negative amount", () => {
    const outcome = validate(["#1", "2026-09-01", "2", "(10.00)", "X", "true"]);
    if (outcome.kind !== "row") throw new Error("expected a row");
    expect(outcome.issues).toHaveLength(1);
    expect(outcome.issues[0]).toMatchObject({ code: "negative_value", severity: "warning", field: "unit_price" });
  });

  it("warns about stray cells beyond the header", () => {
    const outcome = validate([...GOOD, "extra"]);
    expect(outcome.kind === "row" && outcome.issues.map((issue) => issue.code)).toEqual(["extra_cells"]);
  });

  it("fails every row's required fields when the column was never mapped", () => {
    const unmapped = compileValidator({ ...ctx, columnMap: { ...COLUMN_MAP, quantity: null } });
    const outcome = unmapped(GOOD);
    expect(outcome.kind === "row" && outcome.issues[0]).toMatchObject({ code: "required_missing", field: "quantity" });
  });

  it("uses the chosen day/month order", () => {
    const dmy = compileValidator({ ...ctx, options: { dateOrders: { created_at: "DMY" } } });
    const mdy = compileValidator({ ...ctx, options: { dateOrders: { created_at: "MDY" } } });
    const row = ["#1", "01/09/2026", "1", "1", "X", "true"];
    const date = (validate: ReturnType<typeof compileValidator>) => {
      const outcome = validate(row);
      return outcome.kind === "row" ? outcome.record.created_at : null;
    };
    expect(date(dmy)).toMatchObject({ date: "2026-09-01" });
    expect(date(mdy)).toMatchObject({ date: "2026-01-09" });
  });

  it("adds whatever the definition's own record check finds, after the fields have been read", () => {
    const seen: unknown[] = [];
    const checked = compileValidator({
      ...ctx,
      def: {
        ...ORDERS_DEF,
        checkRecord: (record) => {
          seen.push(record.order_id);
          return record.sku === "BAD" ? [{ code: "custom_rule", severity: "error", field: "sku", message: "That SKU isn't allowed" }] : [];
        },
      },
    });
    expect(checked(GOOD)).toMatchObject({ kind: "row", issues: [] });
    const bad = checked(["#2", "2026-09-01", "1", "1", "BAD", "true"]);
    expect(bad.kind === "row" && bad.issues).toEqual([{ code: "custom_rule", severity: "error", field: "sku", message: "That SKU isn't allowed" }]);
    expect(seen).toEqual(["#1001", "#2"]);
  });

  it("only checks the row shape when there is no definition (raw layer)", () => {
    const raw = compileValidator({ def: null, headers: ["A", "B"], columnMap: {}, options: { dateOrders: {} }, timeZone: "UTC" });
    expect(raw(["x", "y"])).toEqual({ kind: "row", record: {}, issues: [] });
    expect(raw(["", ""]).kind).toBe("blank");
  });
});

describe("looksLikeSummaryRow", () => {
  it("recognises totals rows but not data that merely starts with the word", () => {
    expect(looksLikeSummaryRow(["Total"])).toBe(true);
    expect(looksLikeSummaryRow(["", "Grand total:", "5"])).toBe(true);
    expect(looksLikeSummaryRow(["Results from 4 campaigns"])).toBe(true);
    expect(looksLikeSummaryRow(["Subtotal", "", "9"])).toBe(true);
    // Google Ads closes a report with "Total: Account" and, for a campaign report, "Total: Campaigns".
    expect(looksLikeSummaryRow(["Total: Account", "--", "--"])).toBe(true);
    expect(looksLikeSummaryRow(["Total: Campaigns"])).toBe(true);
    expect(looksLikeSummaryRow(["Totally Awesome Pens", "5"])).toBe(false);
    expect(looksLikeSummaryRow(["Total Eclipse Campaign", "5"])).toBe(false);
  });
});

describe("duplicateKey", () => {
  it("uses the whole row by default, ignoring surrounding whitespace", () => {
    const a = duplicateKey(null, {}, ["x", " y "]);
    expect(duplicateKey(null, {}, ["x", "y"])).toBe(a);
    expect(duplicateKey(null, {}, ["x", "z"])).not.toBe(a);
  });

  it("uses the definition's row key when it has one", () => {
    const a = duplicateKey(ORDERS_DEF, { order_id: "#1", sku: "A", quantity: 1 }, ["ignored"]);
    expect(duplicateKey(ORDERS_DEF, { order_id: "#1", sku: "A", quantity: 99 }, ["other"])).toBe(a);
    expect(duplicateKey(ORDERS_DEF, { order_id: "#1", sku: "B", quantity: 1 }, ["ignored"])).not.toBe(a);
  });
});

describe("IssueTally", () => {
  it("groups by kind and field, caps the examples, and sorts errors first", () => {
    const tally = new IssueTally();
    for (let row = 2; row < 12; row++) tally.add({ code: "invalid_date", severity: "error", field: "created_at", message: "bad" }, row);
    for (let row = 2; row < 22; row++) tally.add({ code: "negative_value", severity: "warning", field: "unit_price", message: "neg" }, row);
    const issues = tally.toArray();
    expect(issues.map((issue) => issue.code)).toEqual(["invalid_date", "negative_value"]);
    expect(issues[0].count).toBe(10);
    expect(issues[0].examples).toHaveLength(5);
    expect(issues[1].count).toBe(20);
  });
});

describe("ValidationRun", () => {
  function run(rows: string[][]) {
    const validation = new ValidationRun(ctx);
    const verdicts = rows.map((cells, i) => validation.process(i + 2, cells));
    return { validation, verdicts };
  }

  it("counts valid, invalid, duplicate, warning and totals rows, and stores neither blanks nor totals", () => {
    const { validation, verdicts } = run([
      GOOD,
      ["#1002", "2026-09-03 10:00:00 +0530", "1", "5", "ERA-1", "false"],
      ["", "", "", "", "", ""],
      ["#1003", "not a date", "1", "5", "X", "true"],
      GOOD, // an exact repeat of the first row
      ["#1004", "2026-09-05 10:00:00 +0530", "1", "(5)", "X", "true"],
      ["Total", "", "5", "", "", ""],
    ]);

    expect(validation.counts).toEqual({ total: 5, valid: 3, invalid: 1, duplicate: 1, summary: 1, warning: 1 });
    expect(verdicts.map((v) => v?.status ?? null)).toEqual(["valid", "valid", null, "invalid", "duplicate", "valid", null]);
    expect(verdicts[3]?.reason).toBe("Order date is not a valid date");
    expect(verdicts[4]?.reason).toBe("Duplicate of row 2");
    expect(verdicts[0]?.record).toMatchObject({ order_id: "#1001", quantity: 2 });
    expect(verdicts[3]?.record).toBeNull();
  });

  it("tracks the date range of the valid rows only", () => {
    const { validation } = run([
      ["#1", "2026-09-10 10:00:00 +0530", "1", "1", "A", "true"],
      ["#2", "2026-09-02 10:00:00 +0530", "1", "1", "B", "true"],
      ["#3", "2026-12-31 10:00:00 +0530", "1", "1", "C", "true"],
      ["#4", "2027-01-01 10:00:00 +0530", "bad", "1", "D", "true"], // invalid, so it can't stretch the range
    ]);
    expect(validation.dateRange()).toEqual({ from: "2026-09-02", to: "2026-12-31" });
  });

  it("has no date range without a mapped date field", () => {
    const validation = new ValidationRun({ def: null, headers: ["A"], columnMap: {}, options: { dateOrders: {} }, timeZone: "UTC" });
    validation.process(2, ["x"]);
    expect(validation.dateRange()).toBeNull();
  });

  it("treats the same order with a different SKU as a different row", () => {
    const { validation } = run([
      ["#1", "2026-09-01 10:00:00 +0530", "1", "1", "A", "true"],
      ["#1", "2026-09-01 10:00:00 +0530", "1", "1", "B", "true"],
    ]);
    expect(validation.counts.duplicate).toBe(0);
    expect(validation.counts.valid).toBe(2);
  });

  it("works for another definition too", () => {
    const validation = new ValidationRun({
      def: CAMPAIGN_DEF,
      headers: ["Day", "Campaign name", "Amount spent (INR)"],
      columnMap: { day: "Day", campaign_name: "Campaign name", amount_spent: "Amount spent (INR)", impressions: null, clicks: null },
      options: { dateOrders: { day: "YMD" } },
      timeZone: "Asia/Kolkata",
    });
    expect(validation.process(2, ["2026-09-01", "Summer", "1,200.50"])?.status).toBe("valid");
    expect(validation.process(3, ["2026-09-02", "Summer", "-5"])?.status).toBe("valid"); // negative spend is only a warning
    expect(validation.counts.warning).toBe(1);
    expect(validation.dateRange()).toEqual({ from: "2026-09-01", to: "2026-09-02" });
  });
});

describe("ValidationRun: the same item on two lines of one order", () => {
  // Shopify's export repeats the order name on every line and has no row key: two lines can be identical in every cell.
  const LINES_DEF: ImportDefinition = { ...ORDERS_DEF, rowKey: undefined, groupKey: ["order_id"], repeatsAreLines: true };
  const run = (def: ImportDefinition, rows: string[][]) => {
    const validation = new ValidationRun({ ...ctx, def });
    const verdicts = rows.map((cells, i) => validation.process(i + 2, cells));
    return { validation, statuses: verdicts.map((v) => v?.status) };
  };
  const line = (order: string, sku: string) => [order, "2026-09-01 14:23:45 +0530", "1", "829", sku, "true"];

  it("keeps both lines when the same item is on two lines of one order", () => {
    const { validation, statuses } = run(LINES_DEF, [line("#1", "JOT"), line("#1", "JOT"), line("#2", "PEN")]);
    expect(statuses).toEqual(["valid", "valid", "valid"]);
    expect(validation.counts.duplicate).toBe(0);
  });

  it("keeps three identical lines as three", () => {
    expect(run(LINES_DEF, [line("#1", "JOT"), line("#1", "JOT"), line("#1", "JOT")]).statuses).toEqual(["valid", "valid", "valid"]);
  });

  it("still calls an order block that comes back later in the file a duplicate, line for line", () => {
    const { validation, statuses } = run(LINES_DEF, [line("#1", "JOT"), line("#1", "JOT"), line("#2", "PEN"), line("#1", "JOT"), line("#1", "JOT"), line("#2", "PEN")]);
    expect(statuses).toEqual(["valid", "valid", "valid", "duplicate", "duplicate", "duplicate"]);
    expect(validation.counts.duplicate).toBe(3);
  });

  it("keeps an extra repeated line that the earlier block didn't have", () => {
    expect(run(LINES_DEF, [line("#1", "JOT"), line("#2", "PEN"), line("#1", "JOT"), line("#1", "JOT")]).statuses).toEqual(["valid", "valid", "duplicate", "valid"]);
  });

  it("leaves every other definition as it was: identical rows are duplicates", () => {
    const plain = { ...LINES_DEF, repeatsAreLines: undefined };
    const { validation, statuses } = run(plain, [line("#1", "JOT"), line("#1", "JOT")]);
    expect(statuses).toEqual(["valid", "duplicate"]);
    expect(validation.counts.duplicate).toBe(1);
  });
});

describe("ValidationRun: rupees-only money fields", () => {
  const MONEY_DEF: ImportDefinition = {
    source: "meta_ads",
    reportType: "campaign_performance",
    label: "Money (test)",
    dateField: "day",
    fields: [
      { key: "day", label: "Day", type: "date", required: true, aliases: ["day"] },
      { key: "spend", label: "Amount spent", type: "currency", required: true, rupeesOnly: true, aliases: ["amount spent", "amount spent inr", "amount spent usd"] },
      { key: "other", label: "Other", type: "currency", aliases: ["other"] },
    ],
  };
  const make = (header: string) =>
    new ValidationRun({ def: MONEY_DEF, headers: ["Day", header, "Other"], columnMap: { day: "Day", spend: header, other: "Other" }, options: { dateOrders: { day: "YMD" } }, timeZone: "Asia/Kolkata" });

  it("rejects every value of a column whose header names another currency", () => {
    const run = make("Amount spent (USD)");
    const verdict = run.process(2, ["2026-10-01", "50", ""]);
    expect(verdict?.status).toBe("invalid");
    expect(verdict?.reason).toMatch(/Amount spent is in USD/);
    expect(run.tally.toArray().map((issue) => issue.code)).toContain("currency");
  });

  it("rejects a value that names another currency", () => {
    for (const value of ["USD 50", "$50", "€40", "50 GBP"]) expect(make("Amount spent").process(2, ["2026-10-01", value, ""])?.status, value).toBe("invalid");
  });

  it("takes rupees and plain numbers, and doesn't police other fields", () => {
    const run = make("Amount spent (INR)");
    expect(run.process(2, ["2026-10-01", "₹ 1,200.50", ""])?.status).toBe("valid");
    expect(run.process(3, ["2026-10-02", "99", "$5"])?.status).toBe("valid");
  });
});
