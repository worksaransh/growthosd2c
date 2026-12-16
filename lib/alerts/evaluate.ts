// Checks every rule against the figures and keeps the alerts in step: an alert opens the first time a figure is found over its threshold,
// is reworded as the figure moves, and closes when a later check finds the figure back inside it (or the threshold is removed). A check
// that can't stand on whole, imported days leaves an open alert alone rather than close it on a figure it can't trust.
//
// A check runs when a file is imported or rolled back, when a threshold changes, when the Alerts screen opens and, while the app's worker
// is running, every few minutes. They all go through here, one at a time per business (a lock), so two at once can't open an alert twice.
import type { Prisma } from "@/generated/prisma/client";
import { formatRange, todayInTimezone } from "@/lib/date-range";
import { db } from "@/lib/db";
import { isTrusted, measureRules, type Measured } from "./measure";
import { RULES, alertMessage, backWithinText, compared, isCrossed, type RuleDef, type RuleKey } from "./rules";

export type RuleState = "off" | "crossed" | "ok" | "unchecked";

export type Judgement = {
  state: RuleState;
  /** The figure compared with the threshold, in the threshold's unit. */
  figure: number | null;
  /** The alert's wording, when the threshold is crossed. */
  message: string | null;
  /** Why it was not checked, or what closed an alert. */
  note: string | null;
};

/** Decides one rule for one thing. Pure. */
export function judge(def: RuleDef, threshold: number | null, measured: Measured): Judgement {
  if (threshold === null) return { state: "off", figure: null, message: null, note: "The threshold was removed." };
  const entityLabel = measured.entity?.label ?? null;

  // A source with nothing imported has no latest day to be old: there is nothing to alert on, and an open alert about it is over.
  if (def.bound === "older_than" && measured.value === null) return { state: "ok", figure: null, message: null, note: measured.reason };

  if (!isTrusted(measured)) return { state: "unchecked", figure: null, message: null, note: measured.reason };

  const figure = compared(def, measured);
  if (figure === null) {
    const range = measured.compare ? formatRange(measured.compare) : "the period before";
    return { state: "unchecked", figure: null, message: null, note: `There is nothing to compare with: ${range} isn't fully imported, or had none.` };
  }

  const input = { threshold, figure, value: measured.value as number, previous: measured.previous, window: measured.window, compare: measured.compare, entityLabel, items: measured.items };
  return isCrossed(def, figure, threshold)
    ? { state: "crossed", figure, message: alertMessage(def, input), note: null }
    : { state: "ok", figure, message: null, note: backWithinText(def, input) };
}

export type RuleResult = Judgement & {
  rule: RuleDef;
  /** What the rule is about when it covers several things ("source:orders"); null otherwise. */
  entityRef: string | null;
  entityLabel: string | null;
  threshold: number | null;
  measured: Measured;
};

export type Evaluation = {
  at: Date;
  results: RuleResult[];
  /** How many alerts this check opened, reworded or closed. A screen that shows a count of open alerts elsewhere reloads when it isn't zero. */
  changes: number;
};

/** What an alert keeps about the figures it was raised from, for the screen and the downloads. */
function detailsOf(result: RuleResult): Prisma.InputJsonValue {
  const { measured } = result;
  return {
    threshold: result.threshold,
    figure: result.figure,
    value: measured.value,
    previous: measured.previous,
    status: measured.status,
    window: measured.window ? { from: measured.window.from, to: measured.window.to } : null,
    compare: measured.compare ? { from: measured.compare.from, to: measured.compare.to } : null,
    entityLabel: result.entityLabel,
    items: measured.items ? measured.items.slice(0, 10) : null,
  };
}

/** Held until the transaction ends: checks and threshold changes for one business take turns. */
export async function lockAlerts(tx: Prisma.TransactionClient, businessId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`alerts:${businessId}`}, 0))`;
}

/**
 * Checks run one at a time in this process. A check holds one database connection for its whole transaction (first while it waits its turn
 * for the lock, then while it measures), and measuring needs more connections from the same pool. Ten checks started together (several
 * people opening Alerts as an import finishes) would each hold a connection while waiting, leave none for the one check that has the lock,
 * and stall every query in the app until the transactions timed out. In a line, a waiting check holds nothing.
 */
let line: Promise<unknown> = Promise.resolve();
function inTurn<T>(run: () => Promise<T>): Promise<T> {
  const mine = line.then(run, run);
  line = mine.catch(() => undefined);
  return mine;
}

export function evaluateAlerts(businessId: string, now: Date = new Date()): Promise<Evaluation> {
  return inTurn(() => evaluateNow(businessId, now));
}

async function evaluateNow(businessId: string, now: Date): Promise<Evaluation> {
  return db.$transaction(
    async (tx) => {
      await lockAlerts(tx, businessId);
      const [business, rows] = await Promise.all([
        tx.business.findUniqueOrThrow({ where: { id: businessId }, select: { timezone: true } }),
        tx.businessRule.findMany({ where: { businessId, ruleKey: { in: RULES.map((rule) => rule.key) } }, select: { ruleKey: true, value: true } }),
      ]);
      const thresholds = new Map<string, number>(rows.map((row) => [row.ruleKey, Number(row.value)]));
      const measures = await measureRules(businessId, business.timezone, todayInTimezone(business.timezone, now));

      const results: RuleResult[] = RULES.flatMap((rule) =>
        (measures.get(rule.key) ?? []).map((measured): RuleResult => {
          const threshold = thresholds.get(rule.key) ?? null;
          return { ...judge(rule, threshold, measured), rule, entityRef: measured.entity?.ref ?? null, entityLabel: measured.entity?.label ?? null, threshold, measured };
        }),
      );

      const changes = await reconcile(tx, businessId, results, now);
      return { at: now, results, changes };
    },
    { timeout: 180_000, maxWait: 120_000 },
  );
}

const keyOf = (type: string, entityRef: string | null) => `${type}|${entityRef ?? ""}`;

async function reconcile(tx: Prisma.TransactionClient, businessId: string, results: readonly RuleResult[], now: Date): Promise<number> {
  let changes = 0;
  const open = await tx.alert.findMany({ where: { businessId, resolvedAt: null } });
  const openBy = new Map(open.map((alert) => [keyOf(alert.type, alert.entityRef), alert]));

  for (const result of results) {
    const existing = openBy.get(keyOf(result.rule.key, result.entityRef));
    if (result.state === "crossed") {
      const data = { severity: result.rule.severity, message: result.message as string, details: detailsOf(result) };
      if (!existing) {
        await tx.alert.create({ data: { businessId, type: result.rule.key, entityRef: result.entityRef, triggeredAt: now, ...data } });
        changes += 1;
      } else if (existing.message !== data.message || existing.severity !== data.severity) {
        // Still over the threshold: the same alert, with the latest figures. It keeps the time it was first raised.
        await tx.alert.update({ where: { id: existing.id }, data });
        changes += 1;
      }
    } else if (existing && (result.state === "ok" || result.state === "off")) {
      await tx.alert.update({ where: { id: existing.id }, data: { resolvedAt: now, resolvedReason: result.note ?? "Back within the threshold." } });
      changes += 1;
    }
    // "unchecked": the figure can't be trusted right now, so an open alert stays open as it was.
  }
  return changes;
}

/** The rule keys with a threshold set, for the screens that only need to know that. */
export async function thresholdsOf(businessId: string): Promise<Map<RuleKey, number>> {
  const rows = await db.businessRule.findMany({ where: { businessId, ruleKey: { in: RULES.map((rule) => rule.key) } }, select: { ruleKey: true, value: true } });
  return new Map(rows.map((row) => [row.ruleKey as RuleKey, Number(row.value)]));
}

/**
 * Runs a check for the background callers (an import finishing, the worker's timer) and never throws: a check that fails must not
 * fail the import that triggered it, and the next check tries again. A business with no thresholds has nothing to check.
 */
export async function refreshAlerts(businessId: string): Promise<void> {
  try {
    if ((await db.businessRule.count({ where: { businessId } })) === 0 && (await db.alert.count({ where: { businessId, resolvedAt: null } })) === 0) return;
    await evaluateAlerts(businessId);
  } catch (error) {
    console.error("The alerts check failed:", error);
  }
}

/** Every business that has a threshold, for the worker's timer. */
export async function refreshAllAlerts(): Promise<number> {
  const rows = await db.businessRule.findMany({ distinct: ["businessId"], select: { businessId: true } });
  for (const row of rows) await refreshAlerts(row.businessId);
  return rows.length;
}
