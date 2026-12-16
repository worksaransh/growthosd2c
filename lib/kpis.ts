// The headline KPIs on the Overview. This is the display registry (label, unit, what it needs,
// where it drills down to); the calculations attach to these keys in the metrics engine.
import type { KpiUnit, Polarity } from "./format";
import type { Requirement } from "./requirements";

export type KpiDef = Requirement & {
  key: string;
  label: string;
  unit: KpiUnit;
  polarity: Polarity;
  /** Clicking the tile goes here. */
  href: string;
};

export const OVERVIEW_KPI_GROUPS: { title: string; kpis: KpiDef[] }[] = [
  {
    title: "Sales",
    kpis: [
      { key: "revenue", label: "Revenue", unit: "inr", polarity: "higher_is_better", href: "/revenue", requires: ["shopify"] },
      { key: "net_revenue", label: "Net revenue", unit: "inr", polarity: "higher_is_better", href: "/revenue", requires: ["shopify"] },
      { key: "orders", label: "Orders", unit: "integer", polarity: "higher_is_better", href: "/orders", requires: ["shopify"] },
      { key: "units", label: "Units sold", unit: "integer", polarity: "higher_is_better", href: "/products", requires: ["shopify"] },
      { key: "aov", label: "Average order value", unit: "inr", polarity: "higher_is_better", href: "/orders", requires: ["shopify"] },
    ],
  },
  {
    title: "Marketing",
    kpis: [
      { key: "ad_spend", label: "Marketing spend", unit: "inr", polarity: "neutral", href: "/marketing/channel-performance", requiresAny: ["meta_ads", "google_ads"] },
      { key: "roas", label: "ROAS (platform-reported)", unit: "ratio", polarity: "higher_is_better", href: "/marketing/channel-performance", requiresAny: ["meta_ads", "google_ads"] },
      { key: "cac", label: "CAC", unit: "inr", polarity: "lower_is_better", href: "/marketing/channel-performance", requires: ["shopify"], requiresAny: ["meta_ads", "google_ads"] },
      { key: "mer", label: "MER", unit: "ratio", polarity: "higher_is_better", href: "/marketing/channel-performance", requires: ["shopify"], requiresAny: ["meta_ads", "google_ads"] },
      { key: "delivered_roas", label: "Delivered ROAS", unit: "ratio", polarity: "higher_is_better", href: "/marketing/channel-performance", requires: ["shopify", "prozo"], requiresAny: ["meta_ads", "google_ads"] },
    ],
  },
  {
    title: "Profitability",
    kpis: [
      { key: "contribution_profit", label: "Contribution profit", unit: "inr", polarity: "higher_is_better", href: "/profitability/contribution-margin", requires: ["shopify"], alsoNeeds: ["Product costs (COGS)"] },
      { key: "contribution_margin", label: "Contribution margin", unit: "percent", polarity: "higher_is_better", href: "/profitability/contribution-margin", requires: ["shopify"], alsoNeeds: ["Product costs (COGS)"] },
    ],
  },
  {
    title: "Operations and inventory",
    kpis: [
      { key: "rto_rate", label: "RTO rate", unit: "percent", polarity: "lower_is_better", href: "/operations/rto", requires: ["prozo"] },
      { key: "return_rate", label: "Return rate", unit: "percent", polarity: "lower_is_better", href: "/operations/returns", requiresAny: ["shopify", "prozo"] },
      { key: "inventory_value", label: "Inventory value", unit: "inr", polarity: "neutral", href: "/inventory/stock-overview", requires: ["prozo"], alsoNeeds: ["Product costs (COGS)"] },
    ],
  },
];
