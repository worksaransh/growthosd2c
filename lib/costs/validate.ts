// Checks what a person typed into the cost forms, and turns it into clean values or a message they can act on. Pure, so
// the forms and the server can both use it, and the server never trusts the form to have done so.
import { addDays, isIsoDate } from "@/lib/date-range";
import { COST_BASELINE, costType, type AmountTypeKey, type CostScopeKey, type CostTypeKey } from "./types";

export type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

const MAX_FIXED = 10_000_000;
/** How far ahead a cost may be dated: a planned price change, not a typo in the year. */
const MAX_DAYS_AHEAD = 366;

/** "₹1,250.50", " 62 " or 62 → 1250.5, 62; null when it isn't a plain number. */
export function parseAmount(input: unknown): number | null {
  if (typeof input === "number") return Number.isFinite(input) ? input : null;
  if (typeof input !== "string") return null;
  const text = input.replace(/[₹\s,]/g, "").replace(/^rs\.?/i, "");
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
}

const hasControlCharacters = (text: string): boolean => [...text].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127);

/** A date the cost forms accept: a real calendar day, not before the baseline, not far in the future. */
export function checkDate(input: unknown, today: string, what: string): Checked<string> {
  if (typeof input !== "string" || !isIsoDate(input)) return fail(`${what} needs to be a real date.`);
  if (input < COST_BASELINE) return fail(`${what} can't be before ${COST_BASELINE}.`);
  if (input > addDays(today, MAX_DAYS_AHEAD)) return fail(`${what} is more than a year ahead, which looks like a typing mistake.`);
  return { ok: true, value: input };
}

function checkNote(input: unknown): Checked<string | null> {
  if (input === undefined || input === null) return { ok: true, value: null };
  if (typeof input !== "string") return fail("The note needs to be text.");
  const note = input.trim();
  if (note.length > 300) return fail("Keep the note to 300 characters or fewer.");
  if (hasControlCharacters(note.replace(/[\r\n\t]/g, " "))) return fail("The note has characters that can't be saved.");
  return { ok: true, value: note === "" ? null : note };
}

export type RuleInput = {
  costType: unknown;
  scope: unknown;
  scopeRef: unknown;
  amountType: unknown;
  value: unknown;
  effectiveFrom: unknown;
  note?: unknown;
};

export type CleanRule = {
  costType: CostTypeKey;
  scope: CostScopeKey;
  scopeRef: string | null;
  amountType: AmountTypeKey;
  value: number;
  effectiveFrom: string;
  note: string | null;
};

/** "From this date, this cost is this amount": checks every part and says what is wrong in words. */
export function checkRuleInput(input: RuleInput, today: string): Checked<CleanRule> {
  const type = typeof input.costType === "string" ? costType(input.costType) : undefined;
  if (!type) return fail("Choose which cost this is.");

  const scope = input.scope;
  if (scope !== "global" && scope !== "sku" && scope !== "channel") return fail("Choose what the cost applies to.");
  if (!type.scopes.includes(scope)) {
    return fail(`${type.label} can't be set for ${scope === "sku" ? "one SKU" : scope === "channel" ? "one sales channel" : "everything"}.`);
  }

  let scopeRef: string | null = null;
  if (scope !== "global") {
    if (typeof input.scopeRef !== "string" || input.scopeRef.trim() === "") return fail(scope === "sku" ? "Enter the SKU." : "Choose the sales channel.");
    scopeRef = input.scopeRef.trim();
    if (scopeRef.length > 100) return fail("That name is too long (100 characters at most).");
    if (hasControlCharacters(scopeRef)) return fail("That name has characters that can't be saved.");
  }

  const amountType = input.amountType;
  if (amountType !== "fixed" && amountType !== "percentage") return fail("Choose whether it is a rupee amount or a percentage.");

  const parsed = parseAmount(input.value);
  if (parsed === null) return fail("Enter the amount as a number, such as 62 or 2.5.");
  if (parsed < 0) return fail("The amount can't be negative.");
  if (amountType === "percentage" && parsed > 100) return fail("A percentage can't be more than 100.");
  if (amountType === "fixed" && parsed > MAX_FIXED) return fail("That amount is too large to be right. Check the zeros.");
  const value = Math.round(parsed * 10_000) / 10_000;

  const from = checkDate(input.effectiveFrom, today, "The start date");
  if (!from.ok) return from;
  const note = checkNote(input.note);
  if (!note.ok) return note;

  return { ok: true, value: { costType: type.key, scope, scopeRef, amountType, value, effectiveFrom: from.value, note: note.value } };
}

export type ExpenseInput = {
  category: unknown;
  amount: unknown;
  date: unknown;
  recurrence: unknown;
  endDate?: unknown;
  isFixed: unknown;
  note?: unknown;
};

export type CleanExpense = {
  category: string;
  amount: number;
  date: string;
  recurrence: "once" | "monthly";
  endDate: string | null;
  isFixed: boolean;
  note: string | null;
};

const MAX_EXPENSE = 1_000_000_000;

export function checkExpenseInput(input: ExpenseInput, today: string): Checked<CleanExpense> {
  if (typeof input.category !== "string" || input.category.trim() === "") return fail("Enter what the expense is for, such as Rent or Salaries.");
  const category = input.category.trim().replace(/\s+/g, " ");
  if (category.length > 80) return fail("Keep the name to 80 characters or fewer.");
  if (hasControlCharacters(category)) return fail("That name has characters that can't be saved.");

  const parsed = parseAmount(input.amount);
  if (parsed === null) return fail("Enter the amount as a number, such as 45000.");
  if (parsed <= 0) return fail("The amount has to be more than zero.");
  if (parsed > MAX_EXPENSE) return fail("That amount is too large to be right. Check the zeros.");
  const amount = Math.round(parsed * 100) / 100;
  if (amount <= 0) return fail("The amount has to be at least one paisa.");

  if (input.recurrence !== "once" && input.recurrence !== "monthly") return fail("Choose whether it is one-off or monthly.");
  const recurrence = input.recurrence;

  const date = checkDate(input.date, today, recurrence === "monthly" ? "The start date" : "The date");
  if (!date.ok) return date;

  let endDate: string | null = null;
  if (recurrence === "monthly" && input.endDate !== undefined && input.endDate !== null && input.endDate !== "") {
    const end = checkDate(input.endDate, today, "The end date");
    if (!end.ok) return end;
    if (end.value < date.value) return fail("The end date can't be before the start date.");
    endDate = end.value;
  }

  if (typeof input.isFixed !== "boolean") return fail("Choose whether it is a fixed overhead or another expense.");
  const note = checkNote(input.note);
  if (!note.ok) return note;

  return { ok: true, value: { category, amount, date: date.value, recurrence, endDate, isFixed: input.isFixed, note: note.value } };
}
