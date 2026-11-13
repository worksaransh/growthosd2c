import { cache } from "react";
import { db } from "@/lib/db";
import type { Coverage } from "@/lib/requirements";

/**
 * Which data sources have imported data the dashboards can use. Drives every empty state. Shopify counts once its **orders** are in:
 * its products file only carries product costs (for Cost Master), and its Inventory export only a stock count, so importing either alone
 * doesn't make the sales screens "have data". Prozo counts once its **shipments** are in, for the same reason: its stock report is for the
 * Inventory screens, which check for a stock count themselves.
 */
export const getCoverage = cache(async (businessId: string): Promise<Coverage> => {
  const coverage: Coverage = { shopify: false, meta_ads: false, google_ads: false, prozo: false, payu: false };
  const sources = await db.dataSource.findMany({
    where: { businessId, lastImportAt: { not: null } },
    select: { type: true },
  });
  for (const { type } of sources) {
    if (type !== "custom") coverage[type] = true;
  }
  if (coverage.shopify) {
    const orders = await db.import.count({ where: { businessId, reportType: "orders", status: "complete", dataSource: { type: "shopify" } } });
    coverage.shopify = orders > 0;
  }
  if (coverage.prozo) {
    const shipments = await db.import.count({ where: { businessId, reportType: "shipments", status: "complete", dataSource: { type: "prozo" } } });
    coverage.prozo = shipments > 0;
  }
  return coverage;
});
