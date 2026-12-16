// A month's real bills, typed in from the invoices and kept as "Actual" costs for the monthly P&L. One amount per cost line per month. Leaving a line empty
// removes it, so a line with no bill is "missing", never silently zero. Plain money in rupees, ex-GST.
import { AccessError } from "@/lib/access/errors";
import type { CurrentUser } from "@/lib/access/current-user";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { isIsoDate, startOfMonth } from "@/lib/date-range";
import { LINE_KEYS, lineOf, shareOf } from "./monthly-lines";

export type MonthlyActor = Pick<CurrentUser, "id" | "businessId" | "permissions">;

/** What is typed for one line. Empty strings mean "nothing". When a total and a share are given, the amount is worked out from them. */
export type EntryInput = { lineKey: unknown; amount?: unknown; invoiceTotal?: unknown; sharePercent?: unknown; invoiceRef?: unknown; note?: unknown };

export type CleanEntry = {
  lineKey: string;
  amount: number;
  invoiceTotal: number | null;
  sharePercent: number | null;
  invoiceRef: string | null;
  note: string | null;
};

const MAX_AMOUNT = 1_000_000_000;

function numberOf(value: unknown, label: string): number | null {
  if (value === null || value === undefined) return null;
  const text = typeof value === "number" ? String(value) : typeof value === "string" ? value.replace(/[,₹\s]/g, "") : "";
  if (text === "") return null;
  const parsed = Number(text);
  if (!Number.isFinite(parsed)) throw new AccessError(400, `${label} must be a number.`);
  if (Math.abs(parsed) > MAX_AMOUNT) throw new AccessError(400, `${label} is too large.`);
  return Math.round(parsed * 100) / 100;
}

const textOf = (value: unknown, max: number): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed.slice(0, max);
};

/** Checks one line. Returns null when nothing is entered for it (so it is removed), or the clean entry. Pure. */
export function cleanEntry(input: EntryInput): CleanEntry | null {
  const key = typeof input.lineKey === "string" ? input.lineKey : "";
  const line = lineOf(key);
  if (!line) throw new AccessError(400, "That cost line doesn't exist.");
  const total = numberOf(input.invoiceTotal, `${line.label}: the invoice total`);
  const percent = numberOf(input.sharePercent, `${line.label}: the share`);
  let amount = numberOf(input.amount, line.label);
  if (total !== null || percent !== null) {
    if (total === null || percent === null) throw new AccessError(400, `${line.label}: enter both the invoice total and this brand's share, or neither.`);
    if (percent < 0 || percent > 100) throw new AccessError(400, `${line.label}: the share is a percent from 0 to 100.`);
    amount = shareOf(total, percent);
  }
  if (amount === null) return null;
  if (amount < 0 && !line.signed) throw new AccessError(400, `${line.label} can't be negative. Enter it without a minus sign.`);
  return {
    lineKey: key,
    amount,
    invoiceTotal: total,
    sharePercent: percent,
    invoiceRef: textOf(input.invoiceRef, 80),
    note: textOf(input.note, 300),
  };
}

export function cleanMonth(value: unknown): string {
  const text = typeof value === "string" ? (value.length === 7 ? `${value}-01` : value) : "";
  if (!isIsoDate(text)) throw new AccessError(400, "Choose the month the bills are for.");
  return startOfMonth(text);
}

export type StoredMonthCost = CleanEntry & { updatedAt: string };

const asDate = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);
const num = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));

/** Every line entered for the given months, as `month -> lineKey -> entry`. */
export async function monthlyCostsFor(businessId: string, months: readonly string[]): Promise<Map<string, Map<string, StoredMonthCost>>> {
  const result = new Map<string, Map<string, StoredMonthCost>>();
  if (months.length === 0) return result;
  const rows = await db.monthlyCost.findMany({ where: { businessId, month: { in: months.map(asDate) } } });
  for (const row of rows) {
    const month = row.month.toISOString().slice(0, 10);
    const lines = result.get(month) ?? new Map<string, StoredMonthCost>();
    lines.set(row.lineKey, {
      lineKey: row.lineKey,
      amount: Number(row.amount),
      invoiceTotal: num(row.invoiceTotal),
      sharePercent: num(row.sharePercent),
      invoiceRef: row.invoiceRef,
      note: row.note,
      updatedAt: row.updatedAt.toISOString(),
    });
    result.set(month, lines);
  }
  return result;
}

/** Saves a whole month at once: lines with an amount are written, lines left empty are removed. All or nothing, and written to the activity log. */
export async function saveMonthlyCosts(actor: MonthlyActor, input: { month: unknown; entries: readonly EntryInput[] }): Promise<{ saved: number; removed: number }> {
  if (!actor.permissions.includes("manage.costs")) throw new AccessError(403, "Your role can't change costs. Ask an Owner, an Admin or someone in Finance.");
  const month = cleanMonth(input.month);
  const seen = new Set<string>();
  const clean: CleanEntry[] = [];
  const empty: string[] = [];
  for (const raw of input.entries) {
    const key = typeof raw?.lineKey === "string" ? raw.lineKey : "";
    if (!LINE_KEYS.includes(key)) throw new AccessError(400, "That cost line doesn't exist.");
    if (seen.has(key)) throw new AccessError(400, "A cost line was sent twice.");
    seen.add(key);
    const entry = cleanEntry(raw);
    if (entry) clean.push(entry);
    else empty.push(key);
  }

  return db.$transaction(async (tx) => {
    const before = await tx.monthlyCost.findMany({ where: { businessId: actor.businessId, month: asDate(month) } });
    const beforeByKey = new Map(before.map((row) => [row.lineKey, Number(row.amount)]));
    let saved = 0;
    const changes: Record<string, { before: number | null; after: number | null }> = {};
    for (const entry of clean) {
      const data = { amount: entry.amount, invoiceTotal: entry.invoiceTotal, sharePercent: entry.sharePercent, invoiceRef: entry.invoiceRef, note: entry.note };
      await tx.monthlyCost.upsert({
        where: { businessId_month_lineKey: { businessId: actor.businessId, month: asDate(month), lineKey: entry.lineKey } },
        create: { businessId: actor.businessId, month: asDate(month), lineKey: entry.lineKey, createdById: actor.id, ...data },
        update: data,
      });
      saved += 1;
      if (beforeByKey.get(entry.lineKey) !== entry.amount) changes[entry.lineKey] = { before: beforeByKey.get(entry.lineKey) ?? null, after: entry.amount };
    }
    const toRemove = empty.filter((key) => beforeByKey.has(key));
    if (toRemove.length > 0) {
      await tx.monthlyCost.deleteMany({ where: { businessId: actor.businessId, month: asDate(month), lineKey: { in: toRemove } } });
      for (const key of toRemove) changes[key] = { before: beforeByKey.get(key) ?? null, after: null };
    }
    if (Object.keys(changes).length > 0) {
      await recordAudit(tx, { userId: actor.id, businessId: actor.businessId, action: "cost.monthly_set", entity: "monthly_cost", entityId: month.slice(0, 7), after: { month: month.slice(0, 7), changes } });
    }
    return { saved, removed: toRemove.length };
  });
}
