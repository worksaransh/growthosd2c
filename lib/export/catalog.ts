// Which exports exist and who may download them. Browser-safe (no database): the Export menu on each screen
// reads it, and the download route checks it again on the server.
import type { Access } from "@/lib/access/permissions";

export const EXPORTS = {
  "revenue-daily": { title: "Daily revenue", access: "view.revenue", description: "Gross to net revenue for each day, with orders, units and average order value." },
  "revenue-by-state": { title: "Revenue by state", access: "view.revenue", description: "Orders and net revenue by the state they shipped to." },
  "revenue-by-product": { title: "Revenue by product", access: "view.revenue", description: "Units, gross and net-of-discount value for each SKU." },
  orders: { title: "Orders", access: "view.orders", description: "Every order placed in the period, with its payment, status and net revenue." },
  products: { title: "Products", access: "view.products", description: "Units, gross and net-of-discount value for each SKU." },
  customers: { title: "Customers", access: "view.customers", description: "People who bought in the period, with what they spent and how long they've been buying." },
  "meta-campaigns": { title: "Meta campaigns", access: "view.marketing", description: "Spend, clicks and the platform's own purchase figures for each Meta campaign." },
  "google-campaigns": { title: "Google campaigns", access: "view.marketing", description: "Spend, clicks and the platform's own conversion figures for each Google campaign." },
  "ad-spend-daily": { title: "Daily ad spend", access: "view.marketing", description: "Spend for each day by channel, with impressions, clicks and the cost of a click." },
  shipments: { title: "Shipments", access: "view.operations", description: "Every parcel picked up in the period, with its courier, status, dates and charges." },
  "shipping-by-courier": { title: "Shipping by courier", access: "view.operations", description: "Shipments, delivery and return rates, delivery time and cost for each courier." },
  "payment-transactions": { title: "Payments", access: "view.payments", description: "Every payment attempt in the period, with its mode, status, gateway fee and payout." },
  "payment-modes": { title: "Payments by mode", access: "view.payments", description: "Attempts, success rate, money collected and gateway fees for UPI, cards, net banking and the rest." },
  "payment-refunds": { title: "Refunds", access: "view.payments", description: "Every refund the gateway made in the period, with the payment it was for." },
  "payment-settlements": { title: "Payouts", access: "view.payments", description: "Every payout the gateway made to your bank in the period, with its fees and refunds." },
  "shipping-by-state": { title: "Shipping by state", access: "view.operations", description: "Shipments, delivery and return rates, delivery time and cost for each state." },
  "activity-log": { title: "Activity log", access: "admin.users", description: "Every change to accounts, roles, settings, costs and expenses, every import and every download, with who made it." },
  reconciliation: { title: "Reconciliation gaps", access: "view.data_quality", description: "Every place Shopify's orders, the courier's parcels and the gateway's payments disagree in the period, one row each, with what disagrees." },
  "contribution-daily": { title: "Contribution by day", access: "view.profitability", description: "Revenue kept, each cost, marketing and contribution for each day, with the notes on what is estimated or left out." },
  "product-profitability": { title: "Product profitability", access: "view.profitability", description: "Contribution before marketing for each SKU, with its margin and break-even ROAS." },
  pnl: { title: "Profit and loss", access: "view.profitability", description: "Revenue to contribution to operating profit, month by month, with where each line comes from." },
  "monthly-pnl": { title: "Monthly P&L (workbook layout)", access: "view.profitability", description: "One column per month: revenue ex-GST, the month's bills, net result before and after product cost, each line as a share of revenue." },
  alerts: { title: "Alerts", access: "view.alerts", periodless: true, description: "Every alert raised, open or closed, with what it said, when it was raised and closed, and why it closed." },
  "alert-rules": { title: "Alert thresholds", access: "view.alerts", periodless: true, description: "Every alert the app can raise, the threshold set for it (blank when none), the days it looks at and the screen that shows the figure." },
  "stock-levels": { title: "Stock levels", access: "view.inventory", periodless: true, description: "What the latest stock count says is in stock for every SKU, with where it is and its value at cost." },
  "sku-analysis": { title: "SKU analysis", access: "view.inventory", periodless: true, description: "Every SKU's stock against how fast it has been selling: days of cover, and whether it is out, running low, too much or not selling." },
  "stock-forecast": { title: "Stockout forecast", access: "view.inventory", periodless: true, description: "When each SKU runs out at a slower, usual and faster sales pace. Estimates, not facts." },
  "product-costs": { title: "Product costs", access: "view.profitability", periodless: true, description: "The cost per unit of every SKU that has sold, with the sales it covers." },
  "cost-periods": { title: "Cost history", access: "view.profitability", periodless: true, description: "Every period of every cost (product costs, packaging, fees, shipping), with when it applied and who entered it." },
  expenses: { title: "Expenses", access: "view.profitability", periodless: true, description: "Fixed overheads and other expenses, with how often each repeats." },
} as const satisfies Record<string, { title: string; access: Access; description: string; periodless?: boolean }>;

export type ExportId = keyof typeof EXPORTS;

/** An export that describes the setup as it is now (costs, expenses) rather than a period: it takes no date filter and is named for the day it was made. */
export const isPeriodless = (id: ExportId): boolean => "periodless" in EXPORTS[id];

export const isExportId = (value: string): value is ExportId => Object.hasOwn(EXPORTS, value);

export type ExportFormat = "csv" | "xlsx";
export const isExportFormat = (value: string | null): value is ExportFormat => value === "csv" || value === "xlsx";

/** Excel's own limit is a million rows, but a workbook that size is slow to build and to open: past this, use CSV. */
export const XLSX_ROW_LIMIT = 100_000;
export const CSV_ROW_LIMIT = 1_000_000;
