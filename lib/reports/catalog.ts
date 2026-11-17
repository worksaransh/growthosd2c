// The ready-made reports: each is a workbook of several exports that belong together, for the dates chosen. A report holds only what the
// person asking may see (each sheet is an export with its own permission), and says which sheets were left out. Pure and browser-safe: the
// screen lists from it and the download route checks again on the server.
import { hasAccess, type PermissionKey } from "@/lib/access/permissions";
import { EXPORTS, type ExportId } from "@/lib/export/catalog";

export type ReportDef = {
  id: string;
  title: string;
  description: string;
  /** The exports that become the report's sheets, in order. Summaries by day, product, campaign, courier and the like, not every order. */
  parts: readonly ExportId[];
};

export const REPORTS = [
  {
    id: "daily",
    title: "Daily business report",
    description: "Each day's revenue, ad spend and contribution, side by side.",
    parts: ["revenue-daily", "ad-spend-daily", "contribution-daily"],
  },
  {
    id: "marketing",
    title: "Marketing report",
    description: "Spend by day and by campaign on Meta and Google, with what each platform says it earned.",
    parts: ["ad-spend-daily", "meta-campaigns", "google-campaigns"],
  },
  {
    id: "products",
    title: "Product report",
    description: "Units and revenue for every SKU, and what each one contributes after its costs.",
    parts: ["revenue-by-product", "product-profitability"],
  },
  {
    id: "shipping",
    title: "Shipping and RTO report",
    description: "Shipments, delivery and return rates, delivery time and cost, by courier and by state.",
    parts: ["shipping-by-courier", "shipping-by-state"],
  },
  {
    id: "payments",
    title: "Payments report",
    description: "Success rate, money collected and gateway fees by payment mode, with the refunds and payouts.",
    parts: ["payment-modes", "payment-refunds", "payment-settlements"],
  },
  {
    id: "finance",
    title: "Profit and loss report",
    description: "Revenue to contribution to operating profit, month by month, with each day's contribution and each product's.",
    parts: ["pnl", "contribution-daily", "product-profitability"],
  },
  {
    id: "monthly-pnl",
    title: "Monthly P&L workbook",
    description: "Your workbook's layout from real figures: one column per month, revenue ex-GST, the month's bills, net result, and the plan beside it where there is one.",
    parts: ["monthly-pnl"],
  },
  {
    id: "inventory",
    title: "Inventory report",
    description: "What the latest stock count says is in stock, how fast each SKU sells, and when each runs out (an estimate).",
    parts: ["stock-levels", "sku-analysis", "stock-forecast"],
  },
  {
    id: "trust",
    title: "Data trust report",
    description: "Every place Shopify's orders, the courier's parcels and the gateway's payments disagree.",
    parts: ["reconciliation"],
  },
] as const satisfies readonly ReportDef[];

export type ReportId = (typeof REPORTS)[number]["id"];

export const isReportId = (value: string): value is ReportId => REPORTS.some((report) => report.id === value);
export const reportById = (id: string): ReportDef | undefined => REPORTS.find((report) => report.id === id);

/** What a report holds for someone with these permissions, and what it leaves out because their role can't see it. */
export function partsFor(report: ReportDef, granted: ReadonlySet<PermissionKey>): { included: ExportId[]; leftOut: ExportId[] } {
  const included: ExportId[] = [];
  const leftOut: ExportId[] = [];
  for (const part of report.parts) (hasAccess(granted, EXPORTS[part].access) ? included : leftOut).push(part);
  return { included, leftOut };
}

/** The reports a person can download at all: they hold Reports, and at least one sheet of it is theirs to see. */
export function reportsFor(granted: ReadonlySet<PermissionKey>): { report: ReportDef; included: ExportId[]; leftOut: ExportId[] }[] {
  if (!granted.has("view.reports")) return [];
  return REPORTS.map((report) => ({ report: report as ReportDef, ...partsFor(report, granted) })).filter((entry) => entry.included.length > 0);
}

/** Which kind of imported file each export stands on, so a report can say how far each reaches for the dates chosen. */
export type CoverageKind = "orders" | "ads" | "shipments" | "payments" | "stock" | "pace";

export const PART_SOURCES: Partial<Record<ExportId, readonly CoverageKind[]>> = {
  "revenue-daily": ["orders"],
  "revenue-by-state": ["orders"],
  "revenue-by-product": ["orders"],
  orders: ["orders"],
  products: ["orders"],
  customers: ["orders"],
  "meta-campaigns": ["ads"],
  "google-campaigns": ["ads"],
  "ad-spend-daily": ["ads"],
  shipments: ["shipments"],
  "shipping-by-courier": ["shipments"],
  "shipping-by-state": ["shipments"],
  "payment-transactions": ["payments"],
  "payment-modes": ["payments"],
  "payment-refunds": ["payments"],
  "payment-settlements": ["payments"],
  // A margin stands on the orders, and is partial without the courier's charges and the ad spend.
  "contribution-daily": ["orders", "shipments", "ads"],
  "product-profitability": ["orders", "shipments"],
  pnl: ["orders", "shipments", "ads"],
  "monthly-pnl": ["orders"],
  reconciliation: ["orders", "shipments", "payments"],
  "stock-levels": ["stock"],
  // Sales are measured over the latest 30 days the orders cover, whatever dates the report was asked for, so they are described by the days
  // actually measured ("pace"), not judged against the dates chosen.
  "sku-analysis": ["stock", "pace"],
  "stock-forecast": ["stock", "pace"],
};

export const COVERAGE_LABEL: Record<CoverageKind, string> = { orders: "Shopify orders", ads: "Ad reports", shipments: "Prozo shipments", payments: "PayU payments", stock: "Stock count", pace: "Sales pace" };

/** The kinds of file a set of exports stands on, in a fixed order. */
export function sourcesOf(parts: readonly ExportId[]): CoverageKind[] {
  const wanted = new Set(parts.flatMap((part) => PART_SOURCES[part] ?? []));
  return (["orders", "ads", "shipments", "payments", "stock", "pace"] as const).filter((kind) => wanted.has(kind));
}
