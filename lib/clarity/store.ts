// Clarity's numbers, kept per brand and day. Each save replaces that day's rows for the breakdowns it carries, so reading the same day twice never
// counts it twice (Clarity's last-24-hours window moves, so a later read the same day is the better one).
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { ClarityRow } from "@/lib/connections/clarity";

export async function saveClarity(db: PrismaClient, businessId: string, day: string, rows: readonly ClarityRow[]): Promise<number> {
  if (rows.length === 0 || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return 0;
  const date = new Date(`${day}T00:00:00Z`);
  const breakdowns = [...new Set(rows.map((r) => r.breakdown))];
  await db.$transaction(async (tx) => {
    await tx.clarityInsight.deleteMany({ where: { businessId, day: date, breakdown: { in: breakdowns } } });
    await tx.clarityInsight.createMany({ data: rows.map((r) => ({ businessId, day: date, breakdown: r.breakdown, metric: r.metric, dimension: r.dimension, data: r.data as Prisma.InputJsonValue })) });
  });
  return rows.length;
}
