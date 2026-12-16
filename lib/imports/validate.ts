import { createHash } from "node:crypto";
import { todayInTimezone } from "@/lib/date-range";
import { parseDateTimeCell } from "./date-time";
import type {
  ColumnMap,
  FieldDef,
  ImportDefinition,
  ImportOptions,
  MappedRecord,
  MappedValue,
  RowIssue,
  SummaryIssue,
} from "./types";
import { rejectsHeader } from "./mapping";
import { foreignCurrencyOf, foreignCurrencyOfHeader, isBlank, parseBoolean, parseNumber, parsePercent } from "./values";

// Exports end with a totals row ("Total", "Results from 12 campaigns"). It is not data, and
// importing it would double every figure, so it is skipped and reported.
const SUMMARY_LABEL = /^(?:grand\s+)?totals?(?:\s+of\b.*)?:?$|^totals?\s*:\s*\S|^results?\s+from\b|^sub-?totals?\b/i;

export function looksLikeSummaryRow(cells: string[]): boolean {
  const first = cells.find((cell) => !isBlank(cell));
  return first !== undefined && SUMMARY_LABEL.test(first.trim());
}

type Parsed = { ok: true; value: MappedValue } | { ok: false; code: string; message: string };

function parseField(field: FieldDef, raw: string, dateOrder: ImportOptions["dateOrders"][string], timeZone: string): Parsed {
  const text = raw.trim();
  switch (field.type) {
    case "string":
    case "id":
      return { ok: true, value: text };
    case "integer": {
      const value = parseNumber(text);
      if (value === null) return { ok: false, code: "invalid_number", message: `${field.label} is not a number` };
      if (!Number.isInteger(value)) return { ok: false, code: "invalid_integer", message: `${field.label} must be a whole number` };
      return { ok: true, value };
    }
    case "decimal":
    case "currency": {
      const value = parseNumber(text);
      return value === null
        ? { ok: false, code: "invalid_number", message: `${field.label} is not a number` }
        : { ok: true, value };
    }
    case "percent": {
      const value = parsePercent(text);
      return value === null
        ? { ok: false, code: "invalid_number", message: `${field.label} is not a percentage` }
        : { ok: true, value };
    }
    case "boolean": {
      const value = parseBoolean(text);
      return value === null
        ? { ok: false, code: "invalid_boolean", message: `${field.label} is not yes/no or true/false` }
        : { ok: true, value };
    }
    case "date":
    case "datetime": {
      const value = parseDateTimeCell(text, dateOrder ?? "DMY", timeZone);
      return value === null
        ? { ok: false, code: "invalid_date", message: `${field.label} is not a valid date` }
        : { ok: true, value };
    }
  }
}

export type ValidationContext = {
  def: ImportDefinition | null;
  headers: string[];
  columnMap: ColumnMap;
  options: Pick<ImportOptions, "dateOrders">;
  timeZone: string;
};

export type RowOutcome =
  | { kind: "blank" }
  | { kind: "summary" }
  | { kind: "row"; record: MappedRecord; issues: RowIssue[] };

/** Builds a function that turns one row of cells into a typed record plus any problems found. */
export function compileValidator(ctx: ValidationContext): (cells: string[]) => RowOutcome {
  const columnIndex = new Map(ctx.headers.map((header, index) => [header, index]));
  const bound = (ctx.def?.fields ?? []).map((field) => {
    const header = ctx.columnMap[field.key];
    return {
      field,
      column: header != null && !rejectsHeader(field, header) ? (columnIndex.get(header) ?? -1) : -1,
      order: ctx.options.dateOrders[field.key],
      // A rupees-only column whose own header names another currency: every value in it is in that currency.
      headerCurrency: field.rupeesOnly && header != null ? foreignCurrencyOfHeader(header) : null,
    };
  });

  // Read once, so every row of one file is judged against the same day.
  const info = { today: todayInTimezone(ctx.timeZone) };

  return (cells) => {
    if (cells.every(isBlank)) return { kind: "blank" };
    if (looksLikeSummaryRow(cells)) return { kind: "summary" };

    const issues: RowIssue[] = [];
    if (cells.length > ctx.headers.length && cells.slice(ctx.headers.length).some((cell) => !isBlank(cell))) {
      issues.push({ code: "extra_cells", severity: "warning", message: "Row has more cells than the header has columns" });
    }

    const record: MappedRecord = {};
    for (const { field, column, order, headerCurrency } of bound) {
      const raw = column >= 0 ? (cells[column] ?? "") : "";
      if (isBlank(raw)) {
        record[field.key] = null;
        if (field.required) {
          issues.push({ code: "required_missing", severity: "error", field: field.key, message: `${field.label} is required` });
        }
        continue;
      }
      const foreign = field.rupeesOnly ? (headerCurrency ?? foreignCurrencyOf(raw)) : null;
      if (foreign) {
        record[field.key] = null;
        issues.push({ code: "currency", severity: "error", field: field.key, message: `${field.label} is in ${foreign}. Only INR is supported: nothing here converts currencies.`, value: raw.trim().slice(0, 80) });
        continue;
      }
      const parsed = parseField(field, raw, order, ctx.timeZone);
      if (!parsed.ok) {
        record[field.key] = null;
        issues.push({ code: parsed.code, severity: "error", field: field.key, message: parsed.message, value: raw.trim().slice(0, 80) });
        continue;
      }
      record[field.key] = parsed.value;
      if (field.nonNegative && typeof parsed.value === "number" && parsed.value < 0) {
        issues.push({ code: "negative_value", severity: "warning", field: field.key, message: `${field.label} is negative`, value: raw.trim().slice(0, 80) });
      }
    }
    if (ctx.def?.checkRecord) issues.push(...ctx.def.checkRecord(record, info));
    return { kind: "row", record, issues };
  };
}

/** A mapped value as text, e.g. to group rows by it. */
export function valueText(value: MappedValue | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") return value.instant?.toISOString() ?? value.date;
  return String(value);
}

/** What makes two rows "the same row": the definition's row key, or every cell. */
export function duplicateKey(def: ImportDefinition | null, record: MappedRecord, cells: string[]): string {
  const material = def?.rowKey?.length
    ? def.rowKey.map((key) => valueText(record[key])).join("\u0001")
    : cells.map((cell) => cell.trim()).join("\u0001");
  return createHash("sha1").update(material).digest("hex").slice(0, 16);
}

const EXAMPLES_PER_ISSUE = 5;

/** Groups row problems by kind and field, keeping a few concrete rows of each so they can be found. */
export class IssueTally {
  private groups = new Map<string, SummaryIssue>();

  add(issue: Pick<RowIssue, "code" | "severity" | "field" | "message" | "value">, row: number): void {
    const key = `${issue.code}:${issue.field ?? ""}`;
    let group = this.groups.get(key);
    if (!group) {
      group = { code: issue.code, severity: issue.severity, field: issue.field, count: 0, examples: [] };
      this.groups.set(key, group);
    }
    group.count += 1;
    if (group.examples.length < EXAMPLES_PER_ISSUE) group.examples.push({ row, message: issue.message, value: issue.value });
  }

  /** Errors first, then by how many rows are affected. */
  toArray(): SummaryIssue[] {
    return [...this.groups.values()].sort(
      (a, b) => Number(b.severity === "error") - Number(a.severity === "error") || b.count - a.count,
    );
  }
}

export type RowVerdict = {
  rowNumber: number;
  status: "valid" | "invalid" | "duplicate";
  /** Why the row was rejected, for the error report. */
  reason: string | null;
  record: MappedRecord | null;
};

/** Runs validation over a whole file, row by row, and keeps the running totals. */
export class ValidationRun {
  readonly tally = new IssueTally();
  readonly counts = { total: 0, valid: 0, invalid: 0, duplicate: 0, summary: 0, warning: 0 };
  private readonly validate: (cells: string[]) => RowOutcome;
  private readonly seen = new Map<string, number>();
  // The group (an order) whose rows are being read now, and how often each row has appeared in this block of it.
  private blockGroup: string | null = null;
  private blockCounts = new Map<string, number>();
  private dateFrom: string | null = null;
  private dateTo: string | null = null;

  constructor(private readonly ctx: ValidationContext) {
    this.validate = compileValidator(ctx);
  }

  /** Returns null for rows that aren't stored: blank rows and totals rows. */
  process(rowNumber: number, cells: string[]): RowVerdict | null {
    const outcome = this.validate(cells);
    if (outcome.kind === "blank") return null;
    if (outcome.kind === "summary") {
      this.counts.summary += 1;
      this.tally.add({ code: "summary_row", severity: "warning", message: "Totals row skipped" }, rowNumber);
      return null;
    }

    this.counts.total += 1;
    const { record, issues } = outcome;
    for (const issue of issues) this.tally.add(issue, rowNumber);

    const errors = issues.filter((issue) => issue.severity === "error");
    if (errors.length > 0) {
      this.counts.invalid += 1;
      return { rowNumber, status: "invalid", reason: errors.map((issue) => issue.message).join("; "), record: null };
    }
    if (issues.length > 0) this.counts.warning += 1;

    const key = this.identityOf(record, cells);
    const firstSeen = this.seen.get(key);
    if (firstSeen !== undefined) {
      this.counts.duplicate += 1;
      this.tally.add({ code: "duplicate_row", severity: "warning", message: `Same as row ${firstSeen}` }, rowNumber);
      return { rowNumber, status: "duplicate", reason: `Duplicate of row ${firstSeen}`, record: null };
    }
    this.seen.set(key, rowNumber);

    const dateField = this.ctx.def?.dateField;
    const date = dateField ? record[dateField] : null;
    if (date && typeof date === "object") {
      if (this.dateFrom === null || date.date < this.dateFrom) this.dateFrom = date.date;
      if (this.dateTo === null || date.date > this.dateTo) this.dateTo = date.date;
    }

    this.counts.valid += 1;
    return { rowNumber, status: "valid", reason: null, record };
  }

  /**
   * What makes this row "the same row" as an earlier one. Normally its duplicate key. For a definition whose repeated rows are lines (an order with the
   * same item twice), the key also carries how many identical rows came before it in the same block, so two lines of one order are two rows while
   * the whole block repeated later in the file is still a duplicate.
   */
  private identityOf(record: MappedRecord, cells: string[]): string {
    const def = this.ctx.def;
    const base = duplicateKey(def, record, cells);
    if (!def?.repeatsAreLines || !def.groupKey?.length) return base;
    const group = def.groupKey.map((key) => valueText(record[key])).join("");
    if (group !== this.blockGroup) {
      this.blockGroup = group;
      this.blockCounts = new Map();
    }
    const before = this.blockCounts.get(base) ?? 0;
    this.blockCounts.set(base, before + 1);
    return `${base}#${before}`;
  }

  dateRange(): { from: string; to: string } | null {
    return this.dateFrom && this.dateTo ? { from: this.dateFrom, to: this.dateTo } : null;
  }
}
