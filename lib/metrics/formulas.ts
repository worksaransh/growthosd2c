// The arithmetic behind every metric, as small pure functions so each formula can be read and tested on its own.
// docs/metric-definitions.md is the written definition; these are what the dashboards and exports actually compute.

/** Rounds to two decimals (paise). */
export const money = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;

/** `part / whole`, or null when there is nothing to divide by (never 0, never Infinity: an empty denominator means "no answer"). */
export function ratio(part: number, whole: number): number | null {
  return whole === 0 || !Number.isFinite(part) || !Number.isFinite(whole) ? null : part / whole;
}

export type SalesParts = { gross: number; discounts: number; cancellations: number; refunds: number };

/** Gross revenue, less discounts, less the value of cancelled orders, less refunds on the orders that stood. */
export function netRevenue(parts: SalesParts): number {
  return money(parts.gross - parts.discounts - parts.cancellations - parts.refunds);
}

/** Average order value: net revenue per order that wasn't cancelled. */
export const aov = (net: number, netOrders: number): number | null => {
  const value = ratio(net, netOrders);
  return value === null ? null : money(value);
};

/** Units per transaction. */
export const upt = (units: number, netOrders: number): number | null => ratio(units, netOrders);

export const discountRate = (discounts: number, gross: number): number | null => ratio(discounts, gross);
export const cancellationRate = (cancelledOrders: number, orders: number): number | null => ratio(cancelledOrders, orders);
/** Refunds as a share of what was sold and kept (gross less discounts and cancellations). */
export const refundRate = (refunds: number, parts: SalesParts): number | null => ratio(refunds, parts.gross - parts.discounts - parts.cancellations);

/** Orders paid on delivery as a share of orders that stood. */
export const codShare = (codOrders: number, netOrders: number): number | null => ratio(codOrders, netOrders);

/** Of the people who bought in the period, the share who have bought at least twice (counting the history that was imported). */
export const repeatRate = (repeatCustomers: number, customers: number): number | null => ratio(repeatCustomers, customers);

/** Change from `previous` to `current` as a fraction; null when there is no earlier figure to compare with. */
export function change(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null || previous === 0) return null;
  return (current - previous) / Math.abs(previous);
}

// ── Marketing ──────────────────────────────────────────────────────────────────────────────────

/** What the ad platform says it earned for each rupee it spent. A platform's own claim, never Shopify revenue. */
export const roas = (reportedRevenue: number, spend: number): number | null => ratio(reportedRevenue, spend);
/** Marketing efficiency ratio: all net revenue (not just what ads claim) per rupee of ad spend. */
export const mer = (net: number, spend: number): number | null => ratio(net, spend);
/** Customer acquisition cost: spend per first-time customer. Not the same as cost per purchase. */
export const cac = (spend: number, newCustomers: number): number | null => {
  const value = ratio(spend, newCustomers);
  return value === null ? null : money(value);
};
/** Spend per order, repeat buyers included. */
export const costPerPurchase = (spend: number, orders: number): number | null => {
  const value = ratio(spend, orders);
  return value === null ? null : money(value);
};
export const ctr = (clicks: number, impressions: number): number | null => ratio(clicks, impressions);
export const cpc = (spend: number, clicks: number): number | null => {
  const value = ratio(spend, clicks);
  return value === null ? null : money(value);
};
export const cpm = (spend: number, impressions: number): number | null => {
  const value = ratio(spend * 1000, impressions);
  return value === null ? null : money(value);
};
/** Spend per conversion the platform counted (a platform's own claim, so not the same as the cost per order). */
export const costPerConversion = (spend: number, conversions: number): number | null => {
  const value = ratio(spend, conversions);
  return value === null ? null : money(value);
};
