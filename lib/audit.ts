import type { Prisma, PrismaClient } from "@/generated/prisma/client";

type Db = PrismaClient | Prisma.TransactionClient;

/** Records who did what to which record. Import lifecycle events (upload, import, rollback) all land here. */
export async function recordAudit(
  db: Db,
  entry: {
    userId: string | null;
    action: string;
    entity: string;
    entityId: string;
    before?: Prisma.InputJsonValue;
    after?: Prisma.InputJsonValue;
  },
): Promise<void> {
  await db.auditLog.create({
    data: {
      userId: entry.userId,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId,
      beforeJson: entry.before,
      afterJson: entry.after,
    },
  });
}
