// Turns ad figures into the tiles the marketing screens show: the value, the figure for the comparison period, and how far
// each can be trusted. Two families: a single channel's own figures (what the platform reports), and the blended ones that
// divide Shopify's revenue and customers by ad spend (MER, CAC, cost per purchase).
import type { DataStatus } from "@/lib/data-status";
import { deliveredRoas, type DeliveredRevenue } from "./delivered-revenue";
import { cac, costPerConversion, costPerPurchase, cpc, cpm, ctr, mer, roas } from "./formulas";
import { comparable, type Coverage, type KpiItem } from "./kpis";
import type { AdsSummary } from "./marketing";
import type { SalesSummary } from "./sales";

type Base = Omit<KpiItem, "value" | "previous" | "status">;

const up = "higher_is_better" as const;
const down = "lower_is_better" as const;
const neutral = "neutral" as const;

type ChannelInputs = { current: AdsSummary; previous: AdsSummary; covered: Coverage; previousCovered: Coverage };

/** The tile of one channel's own figure: absent when no ad data covers the period, "partial" when it covers only some of it. */
function channelTile(base: Base, value: number | null, previous: number | null, inputs: ChannelInputs, exact: DataStatus, whyNull: string): KpiItem {
  if (inputs.covered === "none") return { ...base, value: null, previous: null, status: "missing", reason: "No ad data in this period" };
  return {
    ...base,
    value,
    // A change against (or from) a period we only half have would be misleading.
    previous: comparable(inputs.covered, inputs.previousCovered) ? previous : null,
    status: inputs.covered === "complete" ? exact : "partial",
    reason: value === null ? whyNull : undefined,
  };
}

const NOT_REPORTED = "The imported files don't report this";
const NOT_ENOUGH = "Not enough data to work this out";

/** Tiles for the Meta Ads and Google Ads screens, by key. Anything the platform claims is labelled as its own claim. */
export function channelTiles(inputs: ChannelInputs): Record<string, KpiItem> {
  const { current: c, previous: p } = inputs;
  const t = (base: Base, value: number | null, previous: number | null, exact: DataStatus, why = NOT_ENOUGH) => channelTile(base, value, previous, inputs, exact, why);
  const claimed = (summary: AdsSummary) => (summary.conversionValue === null ? null : roas(summary.conversionValue, summary.spendWithValue));
  const perConversion = (summary: AdsSummary) => (summary.conversions === null ? null : costPerConversion(summary.spendWithConversions, summary.conversions));

  return {
    spend: t({ key: "spend", label: "Ad spend", unit: "inr", polarity: neutral }, c.spend, p.spend, "actual"),
    impressions: t({ key: "impressions", label: "Impressions", unit: "integer", polarity: neutral }, c.impressions, p.impressions, "actual"),
    clicks: t({ key: "clicks", label: "Clicks", unit: "integer", polarity: up }, c.clicks, p.clicks, "actual"),
    ctr: t({ key: "ctr", label: "Click-through rate", unit: "percent", polarity: up }, ctr(c.clicks, c.impressions), ctr(p.clicks, p.impressions), "calculated"),
    cpc: t({ key: "cpc", label: "Cost per click", unit: "inr", polarity: down }, cpc(c.spend, c.clicks), cpc(p.spend, p.clicks), "calculated"),
    cpm: t({ key: "cpm", label: "Cost per 1,000 views", unit: "inr", polarity: neutral }, cpm(c.spend, c.impressions), cpm(p.spend, p.impressions), "calculated"),
    conversions: t({ key: "conversions", label: "Purchases (platform-reported)", unit: "integer", polarity: up }, c.conversions, p.conversions, "actual", NOT_REPORTED),
    conversion_value: t({ key: "conversion_value", label: "Purchase value (platform-reported)", unit: "inr", polarity: up }, c.conversionValue, p.conversionValue, "actual", NOT_REPORTED),
    roas: t({ key: "roas", label: "ROAS (platform-reported)", unit: "ratio", polarity: up }, claimed(c), claimed(p), "calculated", NOT_REPORTED),
    cost_per_conversion: t({ key: "cost_per_conversion", label: "Cost per purchase (platform-reported)", unit: "inr", polarity: down }, perConversion(c), perConversion(p), "calculated", NOT_REPORTED),
  };
}

// ── Blended: ads against Shopify ───────────────────────────────────────────────────────────────

type BlendedInputs = {
  ads: { current: AdsSummary; previous: AdsSummary };
  sales: { current: SalesSummary; previous: SalesSummary } | null;
  /** Buyers with no earlier order that stood: the "new customers" CAC divides by. */
  newCustomers: { current: number; previous: number } | null;
  /** Revenue that stayed (not returned), for Delivered ROAS; null when no shipment file lets us tell. */
  delivered?: { current: DeliveredRevenue | null; previous: DeliveredRevenue | null };
  /** How far the ad data covers the period and the comparison period; and the same for the orders. */
  adsCovered: Coverage;
  adsPreviousCovered: Coverage;
  ordersCovered: Coverage;
  ordersPreviousCovered: Coverage;
};

/** Both have to cover a period for a blended figure to be whole; if either covers none of it, there is no figure. */
export function bothCover(a: Coverage, b: Coverage): Coverage {
  if (a === "none" || b === "none") return "none";
  return a === "complete" && b === "complete" ? "complete" : "partial";
}

/**
 * MER, CAC and cost per purchase need Shopify's revenue, orders and new customers as well as the spend. Spend and the
 * platform's ROAS need only the ads. Keys match the Overview's marketing tiles (ad_spend, roas, cac, mer).
 */
export function blendedTiles(inputs: BlendedInputs): Record<string, KpiItem> {
  const { ads, sales, newCustomers } = inputs;
  const covered = bothCover(inputs.adsCovered, inputs.ordersCovered);
  const previousCovered = bothCover(inputs.adsPreviousCovered, inputs.ordersPreviousCovered);

  const adsOnly = (base: Base, value: number | null, previous: number | null, exact: DataStatus, whyNull: string) =>
    channelTile(base, value, previous, { ...ads, covered: inputs.adsCovered, previousCovered: inputs.adsPreviousCovered }, exact, whyNull);

  const blended = (base: Base, value: number | null, previous: number | null, whyNull: string): KpiItem => {
    if (!sales) return { ...base, value: null, previous: null, status: "missing", reason: "Needs Shopify orders" };
    if (inputs.adsCovered === "none") return { ...base, value: null, previous: null, status: "missing", reason: "No ad data in this period" };
    if (inputs.ordersCovered === "none") return { ...base, value: null, previous: null, status: "missing", reason: "No orders in this period" };
    return {
      ...base,
      value,
      previous: comparable(covered, previousCovered) ? previous : null,
      status: covered === "complete" ? "calculated" : "partial",
      reason: value === null ? whyNull : undefined,
    };
  };

  const claimed = (summary: AdsSummary) => (summary.conversionValue === null ? null : roas(summary.conversionValue, summary.spendWithValue));
  const page = "/marketing/channel-performance";

  return {
    ad_spend: adsOnly({ key: "ad_spend", label: "Marketing spend", unit: "inr", polarity: neutral, href: page }, ads.current.spend, ads.previous.spend, "actual", NOT_ENOUGH),
    roas: adsOnly({ key: "roas", label: "ROAS (platform-reported)", unit: "ratio", polarity: up, href: page }, claimed(ads.current), claimed(ads.previous), "calculated", NOT_REPORTED),
    mer: blended(
      { key: "mer", label: "MER", unit: "ratio", polarity: up, href: page },
      sales ? mer(sales.current.netRevenue, ads.current.spend) : null,
      sales ? mer(sales.previous.netRevenue, ads.previous.spend) : null,
      "No spend in this period",
    ),
    cac: blended(
      { key: "cac", label: "CAC", unit: "inr", polarity: down, href: page },
      newCustomers ? cac(ads.current.spend, newCustomers.current) : null,
      newCustomers ? cac(ads.previous.spend, newCustomers.previous) : null,
      "No new customers in this period",
    ),
    cost_per_purchase: blended(
      { key: "cost_per_purchase", label: "Cost per purchase", unit: "inr", polarity: down, href: page },
      sales ? costPerPurchase(ads.current.spend, sales.current.netOrders) : null,
      sales ? costPerPurchase(ads.previous.spend, sales.previous.netOrders) : null,
      "No orders in this period",
    ),
    delivered_roas: deliveredTile(inputs, blended),
    net_revenue: blended(
      { key: "net_revenue", label: "Net revenue (Shopify)", unit: "inr", polarity: up, href: "/revenue" },
      sales ? sales.current.netRevenue : null,
      sales ? sales.previous.netRevenue : null,
      NOT_ENOUGH,
    ),
    new_customers: blended(
      { key: "new_customers", label: "New customers", unit: "integer", polarity: up, href: "/customers" },
      newCustomers ? newCustomers.current : null,
      newCustomers ? newCustomers.previous : null,
      NOT_ENOUGH,
    ),
  };
}

/** ROAS on the revenue that stayed: net revenue less returned orders, with parcels still on their way estimated from the return rate of finished ones. */
function deliveredTile(inputs: BlendedInputs, blended: (base: Base, value: number | null, previous: number | null, whyNull: string) => KpiItem): KpiItem {
  const base: Base = { key: "delivered_roas", label: "Delivered ROAS", unit: "ratio", polarity: up, href: "/marketing/channel-performance" };
  const d = inputs.delivered;
  const now = d?.current ?? null;
  const tile = blended(
    base,
    now ? deliveredRoas(now.keptRevenue, inputs.ads.current.spend) : null,
    d?.previous ? deliveredRoas(d.previous.keptRevenue, inputs.ads.previous.spend) : null,
    d ? "No spend in this period" : "Needs shipment files",
  );
  if (tile.status === "missing") return tile;
  if (!now) return { ...tile, value: null, previous: null, status: "missing", reason: "Needs a shipments file (Prozo) to tell which orders came back" };
  return {
    ...tile,
    status: now.estimated ? "estimated" : tile.status,
    reason: tile.reason ?? (now.estimated ? `${now.orders.open} of ${now.orders.delivered + now.orders.returned + now.orders.open} orders have no delivery outcome yet; their share kept is estimated from your return rate` : undefined),
  };
}
