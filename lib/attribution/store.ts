// Each order's first and last visit as Shopify records them, kept per brand and replaced per order on every read (attribution can still be filling in
// for a few hours after an order, so a later read of the same order is the better one).
import type { PrismaClient } from "@/generated/prisma/client";
import { channelOf, type Visit } from "./channel";

export type VisitRow = Visit & { campaign: string | null };
export type JourneyRow = { orderId: string; ready: boolean; daysToConversion: number | null; first: VisitRow | null; last: VisitRow | null };

export async function saveJourneys(db: PrismaClient, businessId: string, rows: readonly JourneyRow[]): Promise<number> {
  if (rows.length === 0) return 0;
  const data = rows.map((r) => ({
    businessId,
    shopifyOrderId: r.orderId,
    ready: r.ready,
    daysToConversion: r.daysToConversion,
    firstChannel: r.first ? channelOf(r.first) : null,
    firstSource: r.first?.utmSource ?? r.first?.source ?? null,
    firstMedium: r.first?.utmMedium ?? null,
    firstCampaign: r.first?.campaign ?? null,
    lastChannel: r.last ? channelOf(r.last) : null,
    lastSource: r.last?.utmSource ?? r.last?.source ?? null,
    lastMedium: r.last?.utmMedium ?? null,
    lastCampaign: r.last?.campaign ?? null,
  }));
  await db.$transaction(async (tx) => {
    await tx.orderAttribution.deleteMany({ where: { businessId, shopifyOrderId: { in: data.map((d) => d.shopifyOrderId) } } });
    await tx.orderAttribution.createMany({ data });
  });
  return data.length;
}
