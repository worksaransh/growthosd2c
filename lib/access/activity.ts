// The activity log: everything the audit trail recorded for the business, filterable by person, kind of change, dates and a word, a page at
// a time, each entry in plain words. The audit log has no business of its own: what someone did belongs to their business.
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { isIsoDate, type DateRange } from "@/lib/date-range";
import { windowOf } from "@/lib/metrics/period";
import { describeAudit } from "./audit-text";

export const ACTIVITY_KINDS = [
  { key: "all", label: "Everything", prefixes: [] as string[] },
  { key: "access", label: "Accounts, roles and sign-in", prefixes: ["user.", "role."] },
  { key: "settings", label: "Brand settings", prefixes: ["business.", "brand.", "connection."] },
  { key: "imports", label: "Imports and source checks", prefixes: ["import.", "check."] },
  { key: "costs", label: "Costs and expenses", prefixes: ["cost.", "expense."] },
  { key: "alerts", label: "Alert thresholds", prefixes: ["alert_rule."] },
  { key: "downloads", label: "Downloads", prefixes: ["export.", "report."] },
] as const;

export type ActivityKind = (typeof ACTIVITY_KINDS)[number]["key"];

export const isActivityKind = (value: unknown): value is ActivityKind => typeof value === "string" && ACTIVITY_KINDS.some((kind) => kind.key === value);

export const ACTIVITY_PAGE_SIZE = 50;

export type ActivityFilter = {
  kind: ActivityKind;
  userId: string | null;
  /** Both ends or neither. */
  range: DateRange | null;
  q: string;
  page: number;
};

/** Reads a filter from a page's search params, ignoring anything that isn't valid rather than failing on it. */
export function parseActivityFilter(params: Record<string, string | string[] | undefined>): ActivityFilter {
  const one = (key: string) => (typeof params[key] === "string" ? (params[key] as string) : "");
  const from = one("from");
  const to = one("to");
  const page = Number(one("page"));
  return {
    kind: isActivityKind(one("kind")) ? (one("kind") as ActivityKind) : "all",
    userId: one("person") || null,
    range: isIsoDate(from) && isIsoDate(to) && from <= to ? { from, to } : null,
    q: one("q").trim().slice(0, 80),
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

/** The part of a query a filter adds, so the listing and the download choose the same entries. */
export function activityWhere(businessId: string, filter: Omit<ActivityFilter, "page">, timeZone: string): Prisma.AuditLogWhereInput {
  const kind = ACTIVITY_KINDS.find((entry) => entry.key === filter.kind);
  const and: Prisma.AuditLogWhereInput[] = [{ businessId }];
  if (kind && kind.prefixes.length > 0) and.push({ OR: kind.prefixes.map((prefix) => ({ action: { startsWith: prefix } })) });
  if (filter.userId) and.push({ userId: filter.userId });
  if (filter.range) {
    const w = windowOf(filter.range, timeZone);
    and.push({ createdAt: { gte: w.start, lt: w.end } });
  }
  if (filter.q) {
    and.push({ OR: [{ action: { contains: filter.q, mode: "insensitive" } }, { entityId: { contains: filter.q, mode: "insensitive" } }, { user: { email: { contains: filter.q, mode: "insensitive" } } }] });
  }
  return { AND: and };
}

export type ActivityEntry = { id: string; at: Date; who: string; action: string; text: string; about: string };

export async function listActivity(businessId: string, filter: ActivityFilter, timeZone: string): Promise<{ rows: ActivityEntry[]; total: number; pages: number; page: number }> {
  const where = activityWhere(businessId, filter, timeZone);
  const total = await db.auditLog.count({ where });
  const pages = Math.max(1, Math.ceil(total / ACTIVITY_PAGE_SIZE));
  const page = Math.min(filter.page, pages);
  const rows = await db.auditLog.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * ACTIVITY_PAGE_SIZE,
    take: ACTIVITY_PAGE_SIZE,
    select: { id: true, action: true, entityId: true, beforeJson: true, afterJson: true, createdAt: true, user: { select: { email: true } } },
  });
  return {
    total,
    pages,
    page,
    rows: rows.map((row) => ({
      id: row.id,
      at: row.createdAt,
      who: row.user?.email ?? "System",
      action: row.action,
      text: describeAudit({ action: row.action, before: row.beforeJson, after: row.afterJson, entityId: row.entityId }),
      about: row.entityId,
    })),
  };
}

/** The people who have anything in the log, for the filter. */
export async function activityPeople(businessId: string): Promise<{ id: string; email: string }[]> {
  return db.user.findMany({ where: { memberships: { some: { businessId } } }, orderBy: { email: "asc" }, select: { id: true, email: true } });
}
