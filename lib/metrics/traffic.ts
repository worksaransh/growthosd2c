// Website traffic as the analytics platform reports it (see lib/traffic/store.ts). The platform's own numbers, shown next to orders, never mixed into them.
import { db } from "@/lib/db";
import type { DateRange } from "@/lib/date-range";

export type ChannelTraffic = { channel: string; sessions: number; users: number; engagedSessions: number; purchases: number; revenue: number };
export type TrafficSummary = { sessions: number; users: number; engagedSessions: number; purchases: number; revenue: number; days: number; latestDay: string | null };

const bounds = (range: DateRange) => ({ gte: new Date(`${range.from}T00:00:00Z`), lte: new Date(`${range.to}T00:00:00Z`) });

/** Each channel's totals for the period, most sessions first. Users are summed by day, so they can count one person on several days. */
export async function trafficByChannel(businessId: string, range: DateRange): Promise<ChannelTraffic[]> {
  const rows = await db.webTrafficDaily.groupBy({
    by: ["channel"],
    where: { businessId, day: bounds(range) },
    _sum: { sessions: true, users: true, engagedSessions: true, purchases: true, revenue: true },
  });
  return rows
    .map((r) => ({ channel: r.channel, sessions: r._sum.sessions ?? 0, users: r._sum.users ?? 0, engagedSessions: r._sum.engagedSessions ?? 0, purchases: r._sum.purchases ?? 0, revenue: Number(r._sum.revenue ?? 0) }))
    .sort((a, b) => b.sessions - a.sessions || a.channel.localeCompare(b.channel));
}

export async function trafficSummary(businessId: string, range: DateRange): Promise<TrafficSummary | null> {
  const where = { businessId, day: bounds(range) };
  const [sum, days, latest] = await Promise.all([
    db.webTrafficDaily.aggregate({ where, _sum: { sessions: true, users: true, engagedSessions: true, purchases: true, revenue: true }, _count: true }),
    db.webTrafficDaily.findMany({ where, distinct: ["day"], select: { day: true } }),
    db.webTrafficDaily.findFirst({ where: { businessId }, orderBy: { day: "desc" }, select: { day: true } }),
  ]);
  if (sum._count === 0) return null;
  return {
    sessions: sum._sum.sessions ?? 0,
    users: sum._sum.users ?? 0,
    engagedSessions: sum._sum.engagedSessions ?? 0,
    purchases: sum._sum.purchases ?? 0,
    revenue: Number(sum._sum.revenue ?? 0),
    days: days.length,
    latestDay: latest ? latest.day.toISOString().slice(0, 10) : null,
  };
}

/** Whether this brand has any traffic saved at all (so the screen can say "connect Google Analytics" instead of "nothing in this period"). */
export async function hasTraffic(businessId: string): Promise<boolean> {
  return (await db.webTrafficDaily.count({ where: { businessId }, take: 1 })) > 0;
}
