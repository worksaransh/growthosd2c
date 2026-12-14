import { blendedTiles, channelTiles } from "@/lib/metrics/marketing-kpis";
import { periodCoverage, type Coverage, type KpiItem } from "@/lib/metrics/kpis";
import { adCoverage, adsByChannel, adsSummary, type AdChannelKey, type AdCoverage, type AdsSummary } from "@/lib/metrics/marketing";
import { customerSummary, orderCoverage, salesSummary, type OrderCoverage, type SalesSummary } from "@/lib/metrics/sales";
import { loadDeliveredRevenue } from "@/lib/metrics/delivered-revenue";
import type { MetricsContext } from "./context";

export type ChannelData = {
  coverage: AdCoverage;
  covered: Coverage;
  previousCovered: Coverage;
  current: AdsSummary;
  previous: AdsSummary;
  tiles: Record<string, KpiItem>;
};

/** One channel's figures for the chosen period and the one to compare with, and the tiles built from them. */
export async function loadChannel(ctx: MetricsContext, channel: AdChannelKey): Promise<ChannelData> {
  const businessId = ctx.user.businessId;
  const [coverage, current, previous] = await Promise.all([
    adCoverage(businessId, [channel]),
    adsSummary(businessId, ctx.scope.range, [channel]),
    adsSummary(businessId, ctx.scope.compare, [channel]),
  ]);
  const covered = periodCoverage(ctx.scope.range, coverage);
  const previousCovered = periodCoverage(ctx.scope.compare, coverage);
  return { coverage, covered, previousCovered, current, previous, tiles: channelTiles({ current, previous, covered, previousCovered }) };
}

export type BlendedData = {
  adCoverage: AdCoverage;
  orderCoverage: OrderCoverage;
  adsCovered: Coverage;
  ordersCovered: Coverage;
  ads: { current: AdsSummary; previous: AdsSummary };
  byChannel: Record<AdChannelKey, AdsSummary>;
  sales: { current: SalesSummary; previous: SalesSummary } | null;
  newCustomers: { current: number; previous: number } | null;
  tiles: Record<string, KpiItem>;
};

/**
 * Everything the cross-channel screens need: the ad figures of both platforms, Shopify's, and the blended tiles (MER, CAC,
 * cost per purchase). The Shopify side is left out when no orders have been imported, and the tiles say so.
 */
export async function loadBlended(ctx: MetricsContext): Promise<BlendedData> {
  const businessId = ctx.user.businessId;
  const [ads, orders, current, previous, byChannel] = await Promise.all([
    adCoverage(businessId),
    orderCoverage(businessId, ctx.timeZone),
    adsSummary(businessId, ctx.scope.range),
    adsSummary(businessId, ctx.scope.compare),
    adsByChannel(businessId, ctx.scope.range),
  ]);

  const hasOrders = orders !== null;
  const [salesNow, salesBefore, customersNow, customersBefore] = hasOrders
    ? await Promise.all([
        salesSummary(businessId, ctx.current),
        salesSummary(businessId, ctx.previous),
        customerSummary(businessId, ctx.current),
        customerSummary(businessId, ctx.previous),
      ])
    : [null, null, null, null];

  const [deliveredNow, deliveredBefore] = hasOrders
    ? await Promise.all([loadDeliveredRevenue(businessId, ctx.current), loadDeliveredRevenue(businessId, ctx.previous)])
    : [null, null];
  const adsCovered = periodCoverage(ctx.scope.range, ads);
  const adsPreviousCovered = periodCoverage(ctx.scope.compare, ads);
  const ordersCovered = periodCoverage(ctx.scope.range, orders);
  const ordersPreviousCovered = periodCoverage(ctx.scope.compare, orders);
  const sales = salesNow && salesBefore ? { current: salesNow, previous: salesBefore } : null;
  const newCustomers = customersNow && customersBefore ? { current: customersNow.newCustomers, previous: customersBefore.newCustomers } : null;

  return {
    adCoverage: ads,
    orderCoverage: orders,
    adsCovered,
    ordersCovered,
    ads: { current, previous },
    byChannel,
    sales,
    newCustomers,
    tiles: blendedTiles({ ads: { current, previous }, sales, newCustomers, delivered: { current: deliveredNow, previous: deliveredBefore }, adsCovered, adsPreviousCovered, ordersCovered, ordersPreviousCovered }),
  };
}
