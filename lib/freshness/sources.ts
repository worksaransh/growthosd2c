// How old each source's newest data is, per brand, so a screen that looks quiet can be told apart from a feed that has stopped. One query per source, each
// reading only the latest date. A source with nothing loaded is "none", not "old".
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

export type Freshness = { key: string; label: string; latest: Date | null; staleAfterDays: number };

export type FreshnessLevel = "fresh" | "stale" | "none";

export function freshnessLevel(f: Pick<Freshness, "latest" | "staleAfterDays">, now: Date): FreshnessLevel {
  if (!f.latest) return "none";
  const days = (now.getTime() - f.latest.getTime()) / 86_400_000;
  return days > f.staleAfterDays ? "stale" : "fresh";
}

type Row = { latest: Date | null };
const one = async (q: Prisma.Sql): Promise<Date | null> => (await db.$queryRaw<Row[]>(q))[0]?.latest ?? null;

export async function sourceFreshness(businessId: string): Promise<Freshness[]> {
  const [orders, ads, parcels, payments, carts] = await Promise.all([
    one(Prisma.sql`SELECT MAX(order_date) AS latest FROM orders WHERE business_id = ${businessId}`),
    one(Prisma.sql`SELECT MAX(m.date)::timestamp AS latest FROM ad_metrics m JOIN campaigns c ON c.id = m.campaign_id JOIN marketing_channels ch ON ch.id = c.channel_id WHERE ch.business_id = ${businessId}`),
    one(Prisma.sql`SELECT MAX(shipped_at) AS latest FROM shipments WHERE business_id = ${businessId}`),
    one(Prisma.sql`SELECT MAX(transacted_at) AS latest FROM transactions WHERE business_id = ${businessId}`),
    one(Prisma.sql`SELECT MAX(created_at) AS latest FROM abandoned_carts WHERE business_id = ${businessId}`),
  ]);
  return [
    { key: "orders", label: "Orders", latest: orders, staleAfterDays: 2 },
    { key: "ads", label: "Ad spend", latest: ads, staleAfterDays: 2 },
    { key: "parcels", label: "Parcels", latest: parcels, staleAfterDays: 3 },
    { key: "payments", label: "Payments", latest: payments, staleAfterDays: 3 },
    { key: "carts", label: "Abandoned carts", latest: carts, staleAfterDays: 7 },
  ];
}
