// Website traffic from an analytics platform, kept per brand, per day and channel. Each save REPLACES the days it covers, so reading the
// same days again (the platform restates recent ones) can never count a day twice.
import type { PrismaClient } from "@/generated/prisma/client";

export type TrafficRecord = { day: string; channel: string; sessions: number; users: number; engagedSessions: number; purchases: number; revenue: number };

const whole = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};
const amount = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
};

/** The platform's rows as numbers: a blank or odd value is 0, and rows without a valid day are dropped. */
export function cleanTraffic(rows: readonly { day: string; channel: string; sessions: unknown; users: unknown; engaged: unknown; purchases: unknown; revenue: unknown }[]): TrafficRecord[] {
  const merged = new Map<string, TrafficRecord>();
  for (const r of rows) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.day)) continue;
    const channel = (r.channel || "(not set)").slice(0, 80);
    const key = `${r.day}|${channel}`;
    const add: TrafficRecord = { day: r.day, channel, sessions: whole(r.sessions), users: whole(r.users), engagedSessions: whole(r.engaged), purchases: whole(r.purchases), revenue: amount(r.revenue) };
    const have = merged.get(key);
    if (!have) merged.set(key, add);
    else {
      // The same day and channel twice (paged results overlapping): added up, never kept as two rows.
      have.sessions += add.sessions;
      have.users += add.users;
      have.engagedSessions += add.engagedSessions;
      have.purchases += add.purchases;
      have.revenue = Math.round((have.revenue + add.revenue) * 100) / 100;
    }
  }
  return [...merged.values()];
}

/** Saves one read: the days it covers are replaced as a whole, in one transaction. Returns how many rows were written. */
export async function saveTraffic(db: PrismaClient, businessId: string, records: readonly TrafficRecord[], source = "ga4"): Promise<number> {
  if (records.length === 0) return 0;
  const days = records.map((r) => r.day).sort();
  const from = new Date(`${days[0]}T00:00:00Z`);
  const to = new Date(`${days[days.length - 1]}T00:00:00Z`);
  await db.$transaction(async (tx) => {
    await tx.webTrafficDaily.deleteMany({ where: { businessId, source, day: { gte: from, lte: to } } });
    await tx.webTrafficDaily.createMany({
      data: records.map((r) => ({ businessId, source, day: new Date(`${r.day}T00:00:00Z`), channel: r.channel, sessions: r.sessions, users: r.users, engagedSessions: r.engagedSessions, purchases: r.purchases, revenue: r.revenue })),
    });
  });
  return records.length;
}
