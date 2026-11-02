// "Is there still an Owner?" is answered by reading everyone's roles and then writing the change, and two
// requests at once can interleave: each sees two Owners, each demotes one, and none is left. Every
// transaction that changes accounts, roles or who holds which role takes this lock first, so they run one
// at a time per business and each one reads what the one before it committed.
import type { Prisma } from "@/generated/prisma/client";

/** Held until the transaction ends. Take it before reading anything the checks depend on. */
export async function lockAccessChanges(tx: Prisma.TransactionClient, businessId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`access:${businessId}`}, 0))`;
}
