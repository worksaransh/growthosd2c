import type { Prisma, PrismaClient } from "@/generated/prisma/client";

type Db = PrismaClient | Prisma.TransactionClient;

type Entry = {
  userId: string | null;
  action: string;
  entity: string;
  entityId: string;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
};

/**
 * Records who did what to which record, IN WHICH BRAND. Import lifecycle events (upload, import, rollback) all land here. The brand is
 * recorded because one person can act in several brands: a brand's activity log is what was done in it, not what its members did anywhere.
 */
export async function recordAudit(db: Db, entry: Entry & { businessId: string }): Promise<void> {
  await db.auditLog.create({
    data: {
      userId: entry.userId,
      businessId: entry.businessId,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId,
      beforeJson: entry.before,
      afterJson: entry.after,
    },
  });
}

/**
 * An event about a person's own sign-in rather than one brand's data (their account paused after wrong tries, their authenticator turned on or
 * off, their own password changed): one row for each brand they belong to, so every brand's team can see it in its own log.
 */
export async function recordAccountAudit(db: Db, entry: Omit<Entry, "userId"> & { userId: string }): Promise<void> {
  const memberships = await db.membership.findMany({ where: { userId: entry.userId, isActive: true }, select: { businessId: true } });
  if (memberships.length === 0) return;
  await db.auditLog.createMany({
    data: memberships.map(({ businessId }) => ({
      userId: entry.userId,
      businessId,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId,
      beforeJson: entry.before,
      afterJson: entry.after,
    })),
  });
}
