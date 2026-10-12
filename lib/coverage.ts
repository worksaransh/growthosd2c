import { cache } from "react";
import { db } from "@/lib/db";
import type { Coverage } from "@/lib/requirements";

/** Which data sources have at least one completed import. Drives every empty state. */
export const getCoverage = cache(async (businessId: string): Promise<Coverage> => {
  const coverage: Coverage = { shopify: false, meta_ads: false, google_ads: false, prozo: false, payu: false };
  const sources = await db.dataSource.findMany({
    where: { businessId, lastImportAt: { not: null } },
    select: { type: true },
  });
  for (const { type } of sources) {
    if (type !== "custom") coverage[type] = true;
  }
  return coverage;
});
