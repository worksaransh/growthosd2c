// GoKwik's order report, used for what Shopify can't tell us. Orders placed through GoKwik's checkout are created by the app, so Shopify records no storefront
// visit for them (about 98% of your orders), but GoKwik keeps the campaign link's utm tags the buyer arrived with, plus the AWB of the parcel. This reads those
// into the order's source (as its LAST visit: the link the buyer came through to this checkout) and into its tracking number, which links older parcels.
// Idempotent: reading the same report again changes nothing. It never overwrites a visit Shopify itself recorded.
import { parse } from "csv-parse/sync";
import { channelOf } from "./channel";
import { linkParcelsToOrders } from "@/lib/orders/link";
import type { PrismaClient } from "@/generated/prisma/client";

export type GokwikOrder = { orderName: string; utmSource: string | null; utmMedium: string | null; utmCampaign: string | null; utmContent?: string | null; utmTerm?: string | null; awb: string | null };

const clean = (v: string | undefined): string | null => {
  const t = (v ?? "").trim();
  return t === "" || t.toLowerCase() === "na" || t.toLowerCase() === "null" ? null : t;
};

/** The orders in a GoKwik order report (one row per line item; the first row of each order is kept). Anything without a Shopify order name is skipped. */
export function parseGokwikOrders(csvText: string): { orders: GokwikOrder[]; skipped: number } {
  const rows = parse(csvText.replace(/^﻿/, ""), { columns: true, skip_empty_lines: true, relax_column_count: true, bom: true }) as Record<string, string>[];
  const seen = new Map<string, GokwikOrder>();
  let skipped = 0;
  for (const r of rows) {
    const name = clean(r["Shopify Order Name"]);
    if (!name || !/^#?\w+$/.test(name)) {
      skipped += 1;
      continue;
    }
    const orderName = name.startsWith("#") ? name : `#${name}`;
    if (seen.has(orderName)) continue;
    seen.set(orderName, { orderName, utmSource: clean(r["Utm Source"]), utmMedium: clean(r["Utm Medium"]), utmCampaign: clean(r["Utm Campaign"]), utmContent: clean(r["Utm Content"]), utmTerm: clean(r["Utm Term"]), awb: clean(r["AWB Number"])?.replace(/\s+/g, "") ?? null });
  }
  return { orders: [...seen.values()], skipped };
}

export type GokwikResult = { read: number; matchedOrders: number; attributed: number; trackingAdded: number; linkedParcels: number; notFound: number };

export async function applyGokwikOrders(db: PrismaClient, businessId: string, orders: readonly GokwikOrder[]): Promise<GokwikResult> {
  const result: GokwikResult = { read: orders.length, matchedOrders: 0, attributed: 0, trackingAdded: 0, linkedParcels: 0, notFound: 0 };
  const found = await db.order.findMany({ where: { businessId, orderNumber: { in: orders.map((o) => o.orderName) } }, select: { id: true, shopifyOrderId: true, orderNumber: true, trackingNumbers: true } });
  const byName = new Map(found.map((o) => [o.orderNumber, o]));
  for (const g of orders) {
    const order = byName.get(g.orderName);
    if (!order) {
      result.notFound += 1;
      continue;
    }
    result.matchedOrders += 1;
    const hasSource = g.utmSource !== null || g.utmMedium !== null;
    if (hasSource) {
      const lastChannel = channelOf({ source: g.utmSource, sourceType: null, utmSource: g.utmSource, utmMedium: g.utmMedium });
      const existing = await db.orderAttribution.findUnique({ where: { businessId_shopifyOrderId: { businessId, shopifyOrderId: order.shopifyOrderId } } });
      // A visit Shopify recorded itself is better than a checkout tag, so it is never replaced.
      if (!existing) {
        await db.orderAttribution.create({ data: { businessId, shopifyOrderId: order.shopifyOrderId, ready: true, lastChannel, lastSource: g.utmSource, lastMedium: g.utmMedium, lastCampaign: g.utmCampaign, lastContent: g.utmContent ?? null, lastTerm: g.utmTerm ?? null } });
        result.attributed += 1;
      } else if (!existing.lastChannel) {
        await db.orderAttribution.update({ where: { id: existing.id }, data: { ready: true, lastChannel, lastSource: g.utmSource, lastMedium: g.utmMedium, lastCampaign: g.utmCampaign, lastContent: g.utmContent ?? null, lastTerm: g.utmTerm ?? null } });
        result.attributed += 1;
      }
    }
    if (g.awb && !(order.trackingNumbers ?? "").split(" ").includes(g.awb)) {
      await db.order.update({ where: { id: order.id }, data: { trackingNumbers: [order.trackingNumbers, g.awb].filter(Boolean).join(" ") } });
      result.trackingAdded += 1;
    }
  }
  result.linkedParcels = await linkParcelsToOrders(db, businessId);
  return result;
}
