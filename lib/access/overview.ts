// The numbers and recent activity on the access overview. Real counts from the database, nothing assumed.
import { db } from "@/lib/db";
import { ACTIVITY_ACTIONS, describeAudit } from "./audit-text";
import { BUILT_IN_ROLES } from "./permissions";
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
  // People are counted by membership: a person in several brands counts once in each, and is "active" here when switched on here.
  const here = { businessId, isActive: true, user: { isActive: true } };
  const [total, active, onTemporaryPassword, signedIn, withTwoStep, business, customRoles, entries] = await Promise.all([
    db.membership.count({ where: { businessId } }),
    db.membership.count({ where: here }),
    db.membership.count({ where: { ...here, user: { isActive: true, mustChangePassword: true } } }),
    db.membership.count({ where: { businessId, user: { lastLoginAt: { gte: since } } } }),
    db.membership.count({ where: { ...here, user: { isActive: true, twoStepEnabledAt: { not: null } } } }),
    db.business.findUniqueOrThrow({ where: { id: businessId }, select: { twoStepRequired: true } }),
    db.role.count({ where: { businessId } }),
    db.auditLog.findMany({
      where: {
        // What was done in this brand, whoever did it.
        businessId,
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
      custom: customRoles,
    },
    activity: entries.map((entry) => ({
      id: entry.id,
      at: entry.createdAt.toISOString(),
      who: entry.user?.email ?? "System",
      text: describeAudit({ action: entry.action, before: entry.beforeJson, after: entry.afterJson }),
    })),
  };
}
