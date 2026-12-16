// The brands a person can open, side by side for the chosen dates. Each brand is read with that person's own permissions in THAT brand: a figure is shown only
// where their role in that brand allows it, so this screen never shows more than opening each brand in turn would. Money is in rupees for every brand, so the
// total adds up; it covers only the brands the person can open and says so.
import { resolvePermissions, hasAccess, type PermissionKey } from "@/lib/access/permissions";
import type { BrandRef } from "@/lib/access/brand";
import { db } from "@/lib/db";
import { windowOf } from "@/lib/metrics/period";
import { type DateRange, todayInTimezone } from "@/lib/date-range";
import { adsSummary } from "@/lib/metrics/marketing";
import { periodCoverage, type Coverage } from "@/lib/metrics/kpis";
import { orderCoverage, salesSummary } from "@/lib/metrics/sales";
import { freshness, type Freshness } from "./freshness";

export type BrandRow = {
  brand: BrandRef;
  /** The brand's own figures, each null when this person may not see it or there is nothing to show. */
  netRevenue: number | null;
  previousNetRevenue: number | null;
  orders: number | null;
  aov: number | null;
  adSpend: number | null;
  mer: number | null;
  covered: Coverage | null;
  freshness: Freshness | null;
};

async function permissionsIn(userId: string, businessId: string): Promise<Set<PermissionKey>> {
  const held = await db.userRole.findMany({ where: { userId, businessId }, select: { role: { select: { name: true, permissions: true } } } });
  return resolvePermissions(held.map((entry) => entry.role.name), held.map((entry) => entry.role));
}

export async function allBrands(userId: string, brands: readonly BrandRef[], range: DateRange, compare: DateRange): Promise<BrandRow[]> {
  return Promise.all(
    brands.map(async (brand): Promise<BrandRow> => {
      const [granted, business] = await Promise.all([permissionsIn(userId, brand.id), db.business.findUnique({ where: { id: brand.id }, select: { timezone: true } })]);
      const empty: BrandRow = { brand, netRevenue: null, previousNetRevenue: null, orders: null, aov: null, adSpend: null, mer: null, covered: null, freshness: null };
      if (!business || !hasAccess(granted, "view.revenue")) return empty;
      const timeZone = business.timezone;
      const coverage = await orderCoverage(brand.id, timeZone);
      const covered = periodCoverage(range, coverage);
      if (covered === "none") return { ...empty, covered, freshness: freshness(coverage?.to ?? null, todayInTimezone(timeZone)) };
      const [now, before, ads] = await Promise.all([
        salesSummary(brand.id, windowOf(range, timeZone)),
        salesSummary(brand.id, windowOf(compare, timeZone)),
        hasAccess(granted, "view.marketing") ? adsSummary(brand.id, range) : Promise.resolve(null),
      ]);
      const adSpend = ads && ads.spend > 0 ? ads.spend : null;
      return {
        brand,
        netRevenue: now.netRevenue,
        previousNetRevenue: periodCoverage(compare, coverage) === "complete" && covered === "complete" ? before.netRevenue : null,
        orders: now.netOrders,
        aov: now.netOrders > 0 ? Math.round((now.netRevenue / now.netOrders) * 100) / 100 : null,
        adSpend,
        mer: adSpend !== null ? Math.round((now.netRevenue / adSpend) * 100) / 100 : null,
        covered,
        freshness: freshness(coverage?.to ?? null, todayInTimezone(timeZone)),
      };
    }),
  );
}
