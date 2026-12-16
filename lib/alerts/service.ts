// What people do with alerts: set or remove a threshold (only people who manage alerts, only for a figure they may see), and read the
// alerts raised, never showing one about a figure the reader's role can't see. Every change is written to the audit log in words.
import type { Prisma } from "@/generated/prisma/client";
import { AccessError } from "@/lib/access/errors";
import { hasAccess, type PermissionKey } from "@/lib/access/permissions";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { lockAlerts, refreshAlerts } from "./evaluate";
import { RULES, amountText, checkThreshold, ruleByKey, type RuleDef, type RuleKey, type Severity } from "./rules";

export type AlertsActor = { id: string; businessId: string; permissions: readonly PermissionKey[] };

function ruleFor(actor: AlertsActor, key: string): RuleDef {
  if (!actor.permissions.includes("manage.alerts")) throw new AccessError(403, "Your role can't change alert thresholds. Ask an Owner or an Admin.");
  const def = ruleByKey(key);
  if (!def) throw new AccessError(400, "That alert doesn't exist.");
  // Setting an alert on a figure you can't see would reveal it by what it fires on.
  if (!hasAccess(new Set(actor.permissions), def.access)) throw new AccessError(403, "Your role can't see this figure, so it can't set an alert on it.");
  return def;
}

/** Sets (or changes) the threshold of one alert, then checks at once so the screen shows what it means. */
export async function setThreshold(actor: AlertsActor, key: string, raw: unknown): Promise<{ changed: boolean }> {
  const def = ruleFor(actor, key);
  const checked = checkThreshold(def, raw);
  if (!checked.ok) throw new AccessError(400, checked.error);

  const changed = await db.$transaction(
    async (tx) => {
      await lockAlerts(tx, actor.businessId);
      const current = await tx.businessRule.findUnique({ where: { businessId_ruleKey: { businessId: actor.businessId, ruleKey: def.key } }, select: { value: true } });
      const was = current ? Number(current.value) : null;
      if (was === checked.value) return false;
      await tx.businessRule.upsert({
        where: { businessId_ruleKey: { businessId: actor.businessId, ruleKey: def.key } },
        create: { businessId: actor.businessId, ruleKey: def.key, value: checked.value },
        update: { value: checked.value },
      });
      await recordAudit(tx, {
        userId: actor.id,
        businessId: actor.businessId,
        action: "alert_rule.set",
        entity: "alert_rule",
        entityId: def.key,
        before: was === null ? undefined : { rule: def.title, amount: amountText(def, was) },
        after: { rule: def.title, amount: amountText(def, checked.value) },
      });
      return true;
    },
    { timeout: 30_000 },
  );
  if (changed) await refreshAlerts(actor.businessId);
  return { changed };
}

/** Removes a threshold: the alert stops being checked, and an open one is closed. */
export async function removeThreshold(actor: AlertsActor, key: string): Promise<{ changed: boolean }> {
  const def = ruleFor(actor, key);
  const changed = await db.$transaction(
    async (tx) => {
      await lockAlerts(tx, actor.businessId);
      const current = await tx.businessRule.findUnique({ where: { businessId_ruleKey: { businessId: actor.businessId, ruleKey: def.key } }, select: { value: true } });
      if (!current) return false;
      await tx.businessRule.delete({ where: { businessId_ruleKey: { businessId: actor.businessId, ruleKey: def.key } } });
      await recordAudit(tx, { userId: actor.id, businessId: actor.businessId, action: "alert_rule.removed", entity: "alert_rule", entityId: def.key, before: { rule: def.title, amount: amountText(def, Number(current.value)) } });
      return true;
    },
    { timeout: 30_000 },
  );
  if (changed) await refreshAlerts(actor.businessId);
  return { changed };
}

// ── Reading alerts ─────────────────────────────────────────────────────────────────────────────

/** The rules whose figures this reader's role may see. */
export const visibleRules = (granted: ReadonlySet<PermissionKey>): RuleDef[] => RULES.filter((rule) => hasAccess(granted, rule.access));
const visibleKeys = (granted: ReadonlySet<PermissionKey>): RuleKey[] => visibleRules(granted).map((rule) => rule.key);

export type AlertRow = {
  id: string;
  rule: RuleDef;
  severity: Severity;
  message: string;
  /** What it is about when the rule covers several things ("Meta Ads"). */
  about: string | null;
  status: string | null;
  triggeredAt: Date;
  resolvedAt: Date | null;
  resolvedReason: string | null;
  threshold: number | null;
  value: number | null;
};

type Details = { entityLabel?: string | null; status?: string | null; threshold?: number | null; value?: number | null };

function toRow(alert: Prisma.AlertGetPayload<object>, rule: RuleDef): AlertRow {
  const details = (alert.details ?? {}) as Details;
  return {
    id: alert.id,
    rule,
    severity: alert.severity,
    message: alert.message,
    about: details.entityLabel ?? null,
    status: details.status ?? null,
    triggeredAt: alert.triggeredAt,
    resolvedAt: alert.resolvedAt,
    resolvedReason: alert.resolvedReason,
    threshold: typeof details.threshold === "number" ? details.threshold : null,
    value: typeof details.value === "number" ? details.value : null,
  };
}

const SEVERITY_ORDER: Record<string, number> = { critical: 0, warning: 1, info: 2 };

/** The alerts still open, the worst first and the oldest first within that. */
export async function openAlerts(businessId: string, granted: ReadonlySet<PermissionKey>): Promise<AlertRow[]> {
  const rows = await db.alert.findMany({ where: { businessId, resolvedAt: null, type: { in: visibleKeys(granted) } }, orderBy: [{ triggeredAt: "asc" }, { id: "asc" }] });
  return rows
    .map((alert) => toRow(alert, ruleByKey(alert.type) as RuleDef))
    .sort((a, b) => (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9) || a.triggeredAt.getTime() - b.triggeredAt.getTime());
}

/** The alerts closed in the last `days` days, the latest first. */
export async function resolvedAlerts(businessId: string, granted: ReadonlySet<PermissionKey>, days: number, limit = 50, now: Date = new Date()): Promise<AlertRow[]> {
  const since = new Date(now.getTime() - days * 86_400_000);
  const rows = await db.alert.findMany({ where: { businessId, resolvedAt: { gte: since }, type: { in: visibleKeys(granted) } }, orderBy: [{ resolvedAt: "desc" }, { id: "desc" }], take: limit });
  return rows.map((alert) => toRow(alert, ruleByKey(alert.type) as RuleDef));
}

/** Every alert that was open at some point in a period (raised before it ends and not closed before it starts), for the download. */
export async function alertsInPeriod(businessId: string, granted: ReadonlySet<PermissionKey>, window: { start: Date; end: Date }): Promise<AlertRow[]> {
  const rows = await db.alert.findMany({
    where: { businessId, type: { in: visibleKeys(granted) }, triggeredAt: { lt: window.end }, OR: [{ resolvedAt: null }, { resolvedAt: { gte: window.start } }] },
    orderBy: [{ triggeredAt: "desc" }, { id: "desc" }],
  });
  return rows.map((alert) => toRow(alert, ruleByKey(alert.type) as RuleDef));
}

/** Every alert ever raised, the latest first, for the download. */
export async function allAlerts(businessId: string, granted: ReadonlySet<PermissionKey>, limit: number): Promise<AlertRow[]> {
  const rows = await db.alert.findMany({ where: { businessId, type: { in: visibleKeys(granted) } }, orderBy: [{ triggeredAt: "desc" }, { id: "desc" }], take: limit });
  return rows.map((alert) => toRow(alert, ruleByKey(alert.type) as RuleDef));
}

/** How many alerts are open, for the badge beside Alerts in the sidebar. Only those the reader's role may see. */
export async function openAlertCount(businessId: string, granted: ReadonlySet<PermissionKey>): Promise<number> {
  if (!granted.has("view.alerts")) return 0;
  return db.alert.count({ where: { businessId, resolvedAt: null, type: { in: visibleKeys(granted) } } });
}
