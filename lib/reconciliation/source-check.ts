// Checking the dashboard against the source system's own report. A person types in what Shopify's report says for a period; the app works out the same
// figures from the orders it holds, compares them, and keeps the result. A figure is "Verified" only because a comparison like this says so (and only for as
// long as the dashboard still gives the value that was compared), "Mismatch" when the two disagree, and never "Verified" because it merely looks right.
//
// What is compared, and why these four (docs/metric-definitions.md, "Source checks"): Shopify's "Sales over time" report counts an order on the day it was
// placed, in the store's time zone, and, like the dashboard's gross revenue in a store whose prices include tax, shows what customers paid. So, for the same
// days: orders placed; total sales less shipping with returns put back (= items less discounts, tax included, before any cancellation or refund); shipping
// charged; and taxes. Cancellations and refunds are NOT compared: Shopify books a refund on the day it was made and the dashboard on the day the order was
// placed, so the two can't be expected to agree period by period.
import { AccessError } from "@/lib/access/errors";
import type { CurrentUser } from "@/lib/access/current-user";
import { recordAudit } from "@/lib/audit";
import { getBusiness } from "@/lib/business";
import { Prisma } from "@/generated/prisma/client";
import { MAX_RANGE_DAYS, formatRange, isIsoDate, rangeLength, todayInTimezone, type DateRange } from "@/lib/date-range";
import { db } from "@/lib/db";
import { parseNumber } from "@/lib/imports/values";
import { missingSpans } from "@/lib/metrics/coverage";
import { money } from "@/lib/metrics/formulas";
import { periodCoverage } from "@/lib/metrics/kpis";
import { windowOf } from "@/lib/metrics/period";
import { ORDERS, orderCoverage } from "@/lib/metrics/sales";

export type CheckActor = Pick<CurrentUser, "id" | "businessId" | "permissions">;

export const CHECK_SOURCE = "shopify";

export const CHECK_METRICS = [
  { key: "orders", label: "Orders placed", money: false, tolerance: 0 },
  { key: "sales_before_shipping", label: "Sales before shipping, refunds and cancellations (tax included)", money: true, tolerance: 1 },
  { key: "shipping", label: "Shipping charged", money: true, tolerance: 1 },
  { key: "taxes", label: "Taxes charged", money: true, tolerance: 1 },
] as const;
export type CheckMetric = (typeof CHECK_METRICS)[number]["key"];
const METRIC_KEYS = CHECK_METRICS.map((metric) => metric.key) as readonly string[];

export type CheckFigures = Record<CheckMetric, number>;

/** What Shopify's "Sales over time" report shows as totals for the period (Analytics, Reports, Sales). */
export type ShopifyReport = { orders: number; totalSales: number; shippingCharges: number; taxes: number; returns: number };

export type CheckResult = {
  metric: CheckMetric;
  label: string;
  dashboard: number;
  source: number;
  /** Dashboard minus source. */
  difference: number;
  tolerance: number;
  status: "verified" | "mismatch";
  /** What a difference usually means, for a mismatch. */
  note: string | null;
};

/** The figures Shopify's report implies for the four things compared. Returns are put back: they come off total sales on the day of the refund, not of the order. */
export function expectedFromReport(report: ShopifyReport): CheckFigures {
  return {
    orders: report.orders,
    sales_before_shipping: money(report.totalSales - report.shippingCharges + Math.abs(report.returns)),
    shipping: money(report.shippingCharges),
    taxes: money(report.taxes),
  };
}

const HINT: Record<CheckMetric, (difference: number) => string> = {
  orders: (d) => (d > 0 ? "The dashboard holds more orders than Shopify counts: orders imported twice under another number, draft or test orders, or a different time zone moving orders across the period's edge." : "The dashboard holds fewer orders than Shopify counts: some orders aren't imported yet, or a different time zone moved orders across the period's edge."),
  sales_before_shipping: (d) => (d > 0 ? "The dashboard shows more sales than Shopify: orders imported that Shopify doesn't count, or line items that were added or edited after the export." : "The dashboard shows fewer sales than Shopify: orders (or lines of an order) are missing from the imports, or an order was edited after the export."),
  shipping: () => "Shipping charged differs: orders missing from the imports, or shipping edited on an order after the export.",
  taxes: () => "Taxes differ: orders missing from the imports. Shopify's tax figure also falls with refunds, so returns in the period can explain a small gap.",
};

/** Compares the dashboard's figures with what the report implies. Pure. */
export function compareFigures(dashboard: CheckFigures, report: ShopifyReport): CheckResult[] {
  const expected = expectedFromReport(report);
  return CHECK_METRICS.map((metric) => {
    const difference = money(dashboard[metric.key] - expected[metric.key]);
    const status = Math.abs(difference) <= metric.tolerance ? "verified" : "mismatch";
    return {
      metric: metric.key,
      label: metric.label,
      dashboard: dashboard[metric.key],
      source: expected[metric.key],
      difference,
      tolerance: metric.tolerance,
      status,
      note: status === "mismatch" ? HINT[metric.key](difference) : null,
    };
  });
}

/** The dashboard's side, worked out the way Shopify's report counts: every order placed in the period (cancelled ones included), items less discounts. */
export async function dashboardFigures(businessId: string, range: DateRange, timeZone: string): Promise<CheckFigures> {
  const [row] = await db.$queryRaw<{ orders: number; sales: number | null; shipping: number | null; taxes: number | null }[]>(Prisma.sql`
    WITH ${ORDERS(businessId, windowOf(range, timeZone))}
    SELECT COUNT(*)::int AS orders, SUM(gross - discount_total)::float8 AS sales, SUM(shipping_total)::float8 AS shipping, SUM(tax_total)::float8 AS taxes FROM o`);
  return { orders: row?.orders ?? 0, sales_before_shipping: money(row?.sales ?? 0), shipping: money(row?.shipping ?? 0), taxes: money(row?.taxes ?? 0) };
}

// ── Recording ──────────────────────────────────────────────────────────────────────────────────

const need = (actor: CheckActor) => {
  if (!actor.permissions.includes("admin.users")) throw new AccessError(403, "Only an Owner or an Admin can record a check against the source.");
};

function number(input: unknown, label: string, whole = false): number {
  const value = typeof input === "number" ? input : typeof input === "string" ? parseNumber(input) : null;
  if (value === null || !Number.isFinite(value)) throw new AccessError(400, `${label} must be a number, as Shopify's report shows it.`);
  if (whole && !Number.isInteger(value)) throw new AccessError(400, `${label} must be a whole number.`);
  if (value < 0) throw new AccessError(400, `${label} can't be negative. Enter it without a minus sign.`);
  return value;
}

export type RecordInput = { from: unknown; to: unknown; report: Record<string, unknown> | null | undefined; note?: unknown };

/**
 * Compares the dashboard with what Shopify's report says for a period and keeps the result. The period must be fully covered by imported orders: a
 * check over a period with days missing would only compare the gap with Shopify's full figures, and could never "verify" anything. Checking the same
 * period again replaces the earlier check.
 */
export async function recordShopifyCheck(actor: CheckActor, input: RecordInput): Promise<{ range: DateRange; results: CheckResult[] }> {
  need(actor);
  const from = typeof input.from === "string" ? input.from : "";
  const to = typeof input.to === "string" ? input.to : "";
  if (!isIsoDate(from) || !isIsoDate(to) || from > to) throw new AccessError(400, "Choose the first and last day of the period, as in Shopify's report.");
  const range = { from, to };
  if (rangeLength(range) > MAX_RANGE_DAYS) throw new AccessError(400, `A period can be at most ${MAX_RANGE_DAYS.toLocaleString("en-IN")} days.`);
  const report = input.report ?? {};
  const figures: ShopifyReport = {
    orders: number(report.orders, "Orders", true),
    totalSales: number(report.totalSales, "Total sales"),
    shippingCharges: number(report.shippingCharges, "Shipping charges"),
    taxes: number(report.taxes, "Taxes"),
    returns: number(report.returns ?? 0, "Returns"),
  };
  const note = typeof input.note === "string" && input.note.trim() !== "" ? input.note.trim().slice(0, 300) : null;

  const business = await getBusiness(actor.businessId);
  if (to >= todayInTimezone(business.timezone)) throw new AccessError(400, "Check a period that has ended: today's orders are still coming in.");
  const coverage = await orderCoverage(actor.businessId, business.timezone);
  if (periodCoverage(range, coverage) !== "complete") {
    const gaps = missingSpans(range, coverage).map(formatRange).join(", ");
    throw new AccessError(400, `The imported orders don't cover the whole period (nothing imported for ${gaps}). Import them, or check a period they cover.`);
  }

  const results = compareFigures(await dashboardFigures(actor.businessId, range, business.timezone), figures);
  const sourceReport = `Shopify Analytics, Sales over time, ${formatRange(range)}${note ? `. ${note}` : ""}`;
  const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
  const verified = results.filter((result) => result.status === "verified").length;

  await db.$transaction(async (tx) => {
    await tx.metricCheck.deleteMany({ where: { businessId: actor.businessId, source: CHECK_SOURCE, periodFrom: day(from), periodTo: day(to) } });
    await tx.metricCheck.createMany({
      data: results.map((result) => ({
        businessId: actor.businessId,
        source: CHECK_SOURCE,
        metric: result.metric,
        periodFrom: day(from),
        periodTo: day(to),
        dashboardValue: result.dashboard,
        sourceValue: result.source,
        difference: result.difference,
        tolerance: result.tolerance,
        status: result.status,
        note: result.note,
        sourceReport,
        checkedById: actor.id,
      })),
    });
    await recordAudit(tx, {
      userId: actor.id,
      businessId: actor.businessId,
      action: "check.recorded",
      entity: "metric_check",
      entityId: `${CHECK_SOURCE}:${from}:${to}`,
      after: { source: CHECK_SOURCE, from, to, verified, mismatched: results.length - verified },
    });
  });
  return { range, results };
}

// ── Reading ────────────────────────────────────────────────────────────────────────────────────

export type PeriodCheck = {
  range: DateRange;
  checkedAt: string;
  checkedBy: string;
  sourceReport: string;
  results: CheckResult[];
  /** The dashboard still gives the values that were compared. When it doesn't (orders were imported or rolled back since), the check no longer vouches for anything. */
  current: boolean;
  /** verified: all four agreed and still do. mismatch: at least one disagreed. stale: the figures have changed since, so nothing is vouched for. */
  overall: "verified" | "mismatch" | "stale";
};

const iso = (date: Date) => date.toISOString().slice(0, 10);

/** The checks that were recorded, newest first, each judged against what the dashboard says now. */
export async function listChecks(businessId: string, timeZone: string, limit = 10): Promise<PeriodCheck[]> {
  const rows = await db.metricCheck.findMany({
    where: { businessId, source: CHECK_SOURCE },
    orderBy: { createdAt: "desc" },
    include: { checkedBy: { select: { email: true } } },
    take: 400,
  });
  const groups = new Map<string, typeof rows>();
  for (const row of rows) {
    if (!METRIC_KEYS.includes(row.metric)) continue;
    const key = `${iso(row.periodFrom)}:${iso(row.periodTo)}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const out: PeriodCheck[] = [];
  for (const [, group] of [...groups].slice(0, limit)) {
    const range = { from: iso(group[0].periodFrom), to: iso(group[0].periodTo) };
    const now = await dashboardFigures(businessId, range, timeZone);
    const results = CHECK_METRICS.flatMap((metric): CheckResult[] => {
      const row = group.find((entry) => entry.metric === metric.key);
      return row
        ? [{ metric: metric.key, label: metric.label, dashboard: Number(row.dashboardValue), source: Number(row.sourceValue), difference: Number(row.difference), tolerance: Number(row.tolerance), status: row.status === "verified" ? "verified" : "mismatch", note: row.note }]
        : [];
    });
    const current = results.length === CHECK_METRICS.length && results.every((result) => Math.abs(now[result.metric] - result.dashboard) < 0.005);
    out.push({
      range,
      checkedAt: group[0].createdAt.toISOString(),
      checkedBy: group[0].checkedBy.email,
      sourceReport: group[0].sourceReport,
      results,
      current,
      overall: !current ? "stale" : results.every((result) => result.status === "verified") ? "verified" : "mismatch",
    });
  }
  return out;
}

/** The check made for exactly this period, if any (a check says nothing about a different period, even one inside it). */
export async function periodCheck(businessId: string, range: DateRange, timeZone: string): Promise<PeriodCheck | null> {
  const exists = await db.metricCheck.findFirst({ where: { businessId, source: CHECK_SOURCE, periodFrom: new Date(`${range.from}T00:00:00.000Z`), periodTo: new Date(`${range.to}T00:00:00.000Z`) }, select: { id: true } });
  if (!exists) return null;
  const all = await listChecks(businessId, timeZone, 50);
  return all.find((check) => check.range.from === range.from && check.range.to === range.to) ?? null;
}

/** What a verified (or mismatching) check says about a tile, or null when there's no usable check: only a current check counts, and only for the figures it compared. */
export function checkFor(check: PeriodCheck | null, metric: CheckMetric): "verified" | "mismatch" | null {
  if (!check || !check.current) return null;
  const result = check.results.find((entry) => entry.metric === metric);
  return result ? result.status : null;
}

