import type { ImportSource } from "./types";

export type ReportTypeInfo = { key: string; label: string };

export type SourceInfo = {
  key: ImportSource;
  label: string;
  blurb: string;
  reportTypes: ReportTypeInfo[];
};

// The report types each system offers. Which of them can actually be *interpreted* (mapped to
// fields and loaded into the data model) is decided by the registry, one importer at a time. Until
// then an upload still lands in the raw layer, untouched and traceable.
export const SOURCES: SourceInfo[] = [
  {
    key: "shopify",
    label: "Shopify",
    blurb: "Orders, products, customers, refunds",
    reportTypes: [
      { key: "orders", label: "Orders" },
      { key: "products", label: "Products" },
      { key: "customers", label: "Customers" },
      { key: "inventory", label: "Inventory" },
      { key: "refunds", label: "Refunds" },
    ],
  },
  {
    key: "meta_ads",
    label: "Meta Ads",
    blurb: "Campaign, ad set and ad performance",
    reportTypes: [
      { key: "campaign_performance", label: "Campaign performance" },
      { key: "ad_set_performance", label: "Ad set performance" },
      { key: "ad_performance", label: "Ad performance" },
    ],
  },
  {
    key: "google_ads",
    label: "Google Ads",
    blurb: "Campaign, keyword, search term and shopping reports",
    reportTypes: [
      { key: "campaign_performance", label: "Campaign performance" },
      { key: "keyword_performance", label: "Keyword performance" },
      { key: "search_terms", label: "Search terms" },
      { key: "shopping_pmax", label: "Shopping / Performance Max" },
    ],
  },
  {
    key: "prozo",
    label: "Prozo",
    blurb: "Shipments, delivery, NDR, RTO, stock and warehouse",
    reportTypes: [
      { key: "shipments", label: "Shipments" },
      { key: "delivery_status", label: "Delivery status" },
      { key: "ndr", label: "NDR" },
      { key: "rto", label: "RTO" },
      { key: "stock", label: "Stock" },
      { key: "stock_movement", label: "Stock movement" },
      { key: "purchases", label: "Purchases / inbound" },
      { key: "warehouses", label: "Warehouses" },
    ],
  },
  {
    key: "shiprocket",
    label: "Shiprocket",
    blurb: "Shipments, delivery status, NDR and RTO",
    reportTypes: [{ key: "shipments", label: "Shipments" }],
  },
  {
    key: "delhivery",
    label: "Delhivery",
    blurb: "Shipments, delivery status, NDR and RTO",
    reportTypes: [{ key: "shipments", label: "Shipments" }],
  },
  {
    key: "payu",
    label: "PayU",
    blurb: "Transactions, refunds, settlements",
    reportTypes: [
      { key: "transactions", label: "Transactions" },
      { key: "refunds", label: "Refunds" },
      { key: "settlement", label: "Settlement" },
    ],
  },
  {
    key: "custom",
    label: "Other",
    blurb: "Any other CSV or Excel export",
    reportTypes: [],
  },
];

export function getSource(key: string): SourceInfo | undefined {
  return SOURCES.find((source) => source.key === key);
}

export function isImportSource(key: string): key is ImportSource {
  return getSource(key) !== undefined;
}

export function reportTypeLabel(source: ImportSource, reportType: string): string {
  const known = getSource(source)?.reportTypes.find((type) => type.key === reportType);
  if (known) return known.label;
  // Custom report types are stored as slugs: "stock_count" reads as "Stock count".
  const spaced = reportType.replace(/_/g, " ");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

const REPORT_TYPE_KEY = /^[a-z0-9_]{1,40}$/;

export function isValidReportTypeKey(key: string): boolean {
  return REPORT_TYPE_KEY.test(key);
}

/** "Stock Count (Sept)" -> "stock_count_sept" */
export function slugifyReportType(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
}

/** Whether `reportType` is one this source offers (custom sources accept any valid key). */
export function isReportTypeOf(source: ImportSource, reportType: string): boolean {
  if (source === "custom") return isValidReportTypeKey(reportType);
  return !!getSource(source)?.reportTypes.some((type) => type.key === reportType);
}
