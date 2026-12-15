import { cache } from "react";
import { COURIER_SOURCES, isCourierSource } from "@/lib/couriers";
import { db } from "@/lib/db";
import type { Coverage } from "@/lib/requirements";

/**
 * Which data sources have imported data the dashboards can use. Drives every empty state. Shopify counts once its **orders** are in:
 * its products file only carries product costs (for Cost Master), and its Inventory export only a stock count, so importing either alone
 * doesn't make the sales screens "have data". The shipping slot (named `prozo`, the first courier) counts once ANY courier's **shipments** are in (Prozo, Shiprocket or Delhivery), for the same reason: its stock report is for the
 * Inventory screens, which check for a stock count themselves.
 */
export const getCoverage = cache(async (businessId: string): Promise<Coverage> => {
  const coverage: Coverage = { shopify: false, meta_ads: false, google_ads: false, prozo: false, payu: false };
  const sources = await db.dataSource.findMany({
    where: { businessId, lastImportAt: { not: null } },
    select: { type: true },
  });
  for (const { type } of sources) {
    if (isCourierSource(type)) coverage.prozo = true;
    else if (type !== "custom") coverage[type] = true;
  }
  if (coverage.shopify) {
    const orders = await db.import.count({ where: { businessId, reportType: "orders", status: "complete", dataSource: { type: "shopify" } } });
    coverage.shopify = orders > 0;
  }
  // The payments screens ask for "payu", but what they need is a payment gateway's records. GoKwik's reports are loaded straight into the payment tables
  // (the money moves through PayU), so any saved transactions count, not only a PayU file.
  if (!coverage.payu && (await db.transaction.count({ where: { businessId }, take: 1 })) > 0) coverage.payu = true;
  if (coverage.prozo) {
    const shipments = await db.import.count({ where: { businessId, reportType: "shipments", status: "complete", dataSource: { type: { in: [...COURIER_SOURCES] } } } });
    coverage.prozo = shipments > 0;
  }
  return coverage;
});
