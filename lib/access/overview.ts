// The numbers and recent activity on the access overview. Real counts from the database, nothing assumed.
import { db } from "@/lib/db";
import { ACTIVITY_ACTIONS, describeAudit } from "./audit-text";
import { BUILT_IN_ROLES, builtInRole } from "./permissions";
import type { ActivityRow } from "./types";

export type AccessOverview = {
  accounts: { total: number; active: number; disabled: number; onTemporaryPassword: number; signedInLast7Days: number; withTwoStep: number };
  twoStepRequired: boolean;
  roles: { builtIn: number; custom: number };
  activity: ActivityRow[];
};

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const ACTIVITY_LIMIT = 15;

export async function accessOverview(businessId: string): Promise<AccessOverview> {
  const since = new Date(Date.now() - WEEK_MS);
  const [total, active, onTemporaryPassword, signedIn, withTwoStep, business, roles, entries] = await Promise.all([
    db.user.count({ where: { businessId } }),
    db.user.count({ where: { businessId, isActive: true } }),
    db.user.count({ where: { businessId, isActive: true, mustChangePassword: true } }),
    db.user.count({ where: { businessId, lastLoginAt: { gte: since } } }),
    db.user.count({ where: { businessId, isActive: true, twoStepEnabledAt: { not: null } } }),
    db.business.findUniqueOrThrow({ where: { id: businessId }, select: { twoStepRequired: true } }),
    db.role.findMany({ select: { name: true } }),
    db.auditLog.findMany({
      where: {
        // The log has no business of its own; what someone did belongs to their business.
        user: { businessId },
        OR: [
          ...ACTIVITY_ACTIONS.prefixes.map((prefix) => ({ action: { startsWith: prefix } })),
          { action: { in: [...ACTIVITY_ACTIONS.exact] } },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: ACTIVITY_LIMIT,
      select: { id: true, action: true, beforeJson: true, afterJson: true, createdAt: true, user: { select: { email: true } } },
    }),
  ]);

  return {
    accounts: { total, active, disabled: total - active, onTemporaryPassword, signedInLast7Days: signedIn, withTwoStep },
    twoStepRequired: business.twoStepRequired,
    roles: {
      builtIn: BUILT_IN_ROLES.length,
      custom: roles.filter((role) => !builtInRole(role.name)).length,
    },
    activity: entries.map((entry) => ({
      id: entry.id,
      at: entry.createdAt.toISOString(),
      who: entry.user?.email ?? "System",
      text: describeAudit({ action: entry.action, before: entry.beforeJson, after: entry.afterJson }),
    })),
  };
}
