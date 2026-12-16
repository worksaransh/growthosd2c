// The walk from net revenue to contribution (and, with expenses, to operating profit), line by line, each line saying how much to
// trust it: Actual (read from a report), Calculated, Estimated (from a Cost Master rule where no report has the figure), Partial
// (known for some orders only) or Missing (nothing to go on, so left out and listed). Pure: it takes the figures the database
// gave and decides what each line is and what the totals are, so every rule can be read and tested on its own.
//
// A missing cost is never counted as zero without saying so: the subtotals add up what is known, the statement lists what was left
// out, and its status is Partial whenever a cost that matters is missing or only partly known.
import type { ExpenseTotals } from "@/lib/costs/expenses";
import type { DataStatus } from "@/lib/data-status";
import { money, ratio } from "./formulas";
import type { Coverage } from "./kpis";
import type { ProfitSummary } from "./profitability";

export type StatementInputs = {
  profit: ProfitSummary;
  /** How much of the period the imported orders cover. */
  ordersCovered: Coverage;
  /** Whether any shipments report has been imported at all (without one, no order can be known to have come back). */
  shipmentsImported: boolean;
  /** Ad spend over the period, and how much of the period the ad reports cover. */
  ads: { spend: number; covered: Coverage; /** Meta and Google apart, each with the coverage of its own reports; when given, the statement shows them under the marketing total. */ split?: { meta: { spend: number; covered: Coverage }; google: { spend: number; covered: Coverage } } };
  /** Expenses over the period; null when none have been entered at all. */
  expenses: ExpenseTotals | null;
};

/** "part" is a share of the line above it (Meta and Google under the marketing total): shown indented, never added again. */
export type LineKind = "revenue" | "cost" | "subtotal" | "expense" | "memo" | "part";

export type StatementLine = {
  key: string;
  label: string;
  kind: LineKind;
  /** Revenue and subtotals as they are, costs as positive amounts to take off. Null when it can't be worked out. */
  amount: number | null;
  status: DataStatus;
  /** Plain words on where the figure comes from and how much of it is real. */
  basis: string;
  /** A screen that shows what is behind the line, when there is one worth opening. */
  link?: { href: string; label: string };
};

export type Statement = {
  lines: StatementLine[];
  /** Revenue kept: net revenue less the net revenue of orders whose parcel came back. */
  keptRevenue: number;
  contributionBeforeMarketing: number;
  contribution: number;
  /** Null until expenses are entered. */
  operatingProfit: number | null;
  /** Contribution ÷ revenue kept. */
  margin: number | null;
  marginBeforeMarketing: number | null;
  /** The ROAS at which ad spend would use up all of the contribution before marketing. Null when that contribution isn't positive. */
  breakEvenRoas: number | null;
  /** Contribution per order that was kept. */
  perOrder: number | null;
  /** How far to trust the contribution, and the operating profit. */
  status: DataStatus;
  profitStatus: DataStatus;
  /** What was left out for want of any figure, what was estimated, and what is known for only some orders. */
  notIncluded: string[];
  estimated: string[];
  partial: string[];
};

export const UNMATCHED_ORDERS_PATH = "/operations/unmatched-orders";

const RANK: Record<DataStatus, number> = { verified: 0, actual: 0, calculated: 1, estimated: 2, partial: 3, mismatch: 3, missing: 4 };

/** How far to trust a total built from lines: any missing or partial part makes it Partial, else any estimate makes it Estimated. */
export function combineStatus(parts: readonly DataStatus[]): DataStatus {
  if (parts.length === 0) return "calculated";
  const worst = parts.reduce((a, b) => (RANK[b] > RANK[a] ? b : a));
  if (worst === "missing" || worst === "mismatch") return "partial"; // a part nobody can vouch for, or that disagrees with its source, makes the total partial
  if (worst === "actual" || worst === "verified") return "calculated"; // a sum is worked out, even from figures that were each read from a report
  return worst;
}

const pct = (part: number, whole: number): string => `${Math.round((100 * part) / whole)}%`;
const count = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;

type Basis = { amount: number | null; status: DataStatus; basis: string };

/** A cost that is the sum of what reports said for some orders and what a rule estimated for others (shipping, return shipping, payment fees). */
function reportOrRule(bucket: { actual: number; estimated: number; actualOrders: number; estimatedOrders: number; missingOrders: number }, what: { none: string; zero: string; report: string }): Basis {
  const known = bucket.actualOrders + bucket.estimatedOrders;
  const total = known + bucket.missingOrders;
  const amount = money(bucket.actual + bucket.estimated);
  if (total === 0 && bucket.actual === 0) return { amount: 0, status: "calculated", basis: what.zero };
  if (known === 0 && bucket.actual === 0) return { amount: null, status: "missing", basis: what.none };
  if (bucket.missingOrders > 0) return { amount, status: "partial", basis: `Known for ${known.toLocaleString("en-IN")} of ${total.toLocaleString("en-IN")} orders; the other ${count(bucket.missingOrders, "order")} ${bucket.missingOrders === 1 ? "has" : "have"} neither a ${what.report} nor an estimate, so ${bucket.missingOrders === 1 ? "is" : "are"} left out.` };
  if (bucket.estimatedOrders > 0) {
    const real = bucket.actualOrders > 0 ? `${what.report} for ${count(bucket.actualOrders, "order")}, ` : "";
    return { amount, status: "estimated", basis: `${real}an estimate from Cost Master for ${count(bucket.estimatedOrders, "order")}.` };
  }
  return { amount, status: "actual", basis: `From the ${what.report} for ${count(bucket.actualOrders, "order")}.` };
}

/** A per-order cost from Cost Master (packaging and the like): set for every order, for some, or for none. */
function perOrderRule(cost: number, ordersWithout: number, orders: number, label: string): Basis {
  if (orders === 0) return { amount: 0, status: "calculated", basis: "No orders in this period." };
  if (ordersWithout >= orders) return { amount: null, status: "missing", basis: `No ${label.toLowerCase()} cost is set in Cost Master for these orders' dates, so it is left out.` };
  if (ordersWithout > 0) return { amount: cost, status: "partial", basis: `Set for ${(orders - ordersWithout).toLocaleString("en-IN")} of ${orders.toLocaleString("en-IN")} orders; the other ${count(ordersWithout, "order")} (placed before the cost starts) ${ordersWithout === 1 ? "has" : "have"} none.` };
  return { amount: cost, status: "calculated", basis: `A rule from Cost Master on all ${orders.toLocaleString("en-IN")} orders.` };
}

function cogsBasis(p: ProfitSummary): Basis {
  const known = money(p.cogs.actual + p.cogs.estimated);
  if (p.cogs.units === 0 && p.cogs.baseValue === 0) return { amount: 0, status: "calculated", basis: "No units were kept in this period." };
  if (p.cogs.unitsCosted === 0) return { amount: null, status: "missing", basis: "No product cost is set for any SKU that sold, so margins are overstated. Set them in Cost Master or import Shopify's products file." };
  if (p.cogs.uncostedValue > 0) {
    return { amount: known, status: "partial", basis: `${pct(p.cogs.unitsCosted, p.cogs.units)} of the units sold have a cost; the rest (${pct(p.cogs.uncostedValue, p.cogs.baseValue)} of sales value) has none, so is left out.` };
  }
  if (p.cogs.estimated > 0) return { amount: known, status: "estimated", basis: `Every unit has a cost; ${pct(p.cogs.estimated, known)} of the total comes from the store-wide estimate for SKUs with no cost of their own.` };
  return { amount: known, status: "calculated", basis: `Units × each SKU's cost on the day it was ordered, for all ${p.cogs.units.toLocaleString("en-IN")} units kept.` };
}

export function buildStatement(inputs: StatementInputs): Statement {
  const { profit: p, ordersCovered, shipmentsImported, ads, expenses } = inputs;

  // ── Revenue ──
  const netStatus: DataStatus = ordersCovered === "complete" ? "calculated" : ordersCovered === "none" ? "missing" : "partial";
  const noOrdersBasis = ordersCovered === "none" ? "No orders are imported for this period." : "";
  const net: StatementLine = {
    key: "net_revenue",
    label: "Net revenue",
    kind: "revenue",
    amount: ordersCovered === "none" ? null : p.netRevenue,
    status: netStatus,
    basis: noOrdersBasis || `Shopify's net revenue on ${count(p.orders, "order")} that stood. It includes the GST in your prices.`,
  };

  let rto: StatementLine;
  if (!shipmentsImported) {
    rto = { key: "rto_revenue", label: "Orders that came back (RTO)", kind: "cost", amount: null, status: "missing", basis: "No shipments report is imported, so orders whose parcel came back can't be taken out. Revenue is overstated by their value." };
  } else {
    const unmatched = Math.max(p.orders - p.parcelOrders, 0);
    rto = {
      key: "rto_revenue",
      label: "Orders that came back (RTO)",
      kind: "cost",
      amount: p.rtoRevenue,
      status: unmatched > 0 ? "partial" : "calculated",
      basis:
        `${count(p.rtoOrders, "order")} came back to you, and Shopify still counts ${p.rtoRevenue > 0 ? "their value as sales" : "no value for them"}. ` +
        (unmatched > 0 ? `${count(unmatched, "order")} ${unmatched === 1 ? "has" : "have"} no parcel in the report yet, so can't be known to have come back: this is a minimum.` : "Every order has a parcel in the report."),
      link: unmatched > 0 ? { href: UNMATCHED_ORDERS_PATH, label: "See the orders with no parcel" } : undefined,
    };
  }

  const cogs = cogsBasis(p);
  const packaging = perOrderRule(p.packaging.cost, p.packaging.ordersWithout, p.orders, "Packaging");
  const warehouse = perOrderRule(p.warehouse.cost, p.warehouse.ordersWithout, p.orders, "Warehouse and handling");
  const other = perOrderRule(p.other.cost, p.other.ordersWithout, p.orders, "Other per-order");
  const shipping = reportOrRule(p.shipping, {
    none: shipmentsImported
      ? "These orders have no charge in a shipments report and no Shipping estimate is set, so the cost is left out."
      : "No shipments report is imported and no Shipping estimate is set in Cost Master, so the cost is left out.",
    zero: "No order was shipped in this period.",
    report: "courier's charge",
  });
  const rtoCost: Basis = !shipmentsImported && p.rtoOrders === 0
    ? { amount: null, status: "missing", basis: "No shipments report is imported, so the cost of parcels that came back isn't known." }
    : reportOrRule(p.rtoCost, { none: "These parcels have no charge in the report and no estimate is set, so the cost is left out.", zero: "No parcel came back in this period.", report: "courier's charge, going out and coming back" });
  const fees = reportOrRule(p.paymentFees, { none: "No payment gateway report is imported and no payment-fee estimate is set in Cost Master, so the cost is left out.", zero: "No order was paid online in this period.", report: "gateway's fee and GST" });
  const marketing: Basis =
    ads.covered === "none"
      ? { amount: null, status: "missing", basis: "No ad spend is imported for this period." }
      : { amount: money(ads.spend), status: ads.covered === "complete" ? "actual" : "partial", basis: ads.covered === "complete" ? "Spend reported by Meta Ads and Google Ads for the period." : "The ad reports cover only part of this period, so spend is understated." };

  const channel = (key: string, label: string, c: { spend: number; covered: Coverage }): StatementLine => ({
    key,
    label: `of which ${label}`,
    kind: "part",
    amount: c.covered === "none" ? null : money(c.spend),
    status: c.covered === "none" ? "missing" : c.covered === "complete" ? "actual" : "partial",
    basis: c.covered === "none" ? `No ${label} spend is imported for this period, so it is not in the total.` : c.covered === "complete" ? `Spend reported by ${label} for the period.` : `${label}'s reports cover only part of this period, so its spend is understated.`,
  });
  if (ads.split && ads.covered !== "none") {
    const silent = [ads.split.meta.covered === "none" && "Meta Ads", ads.split.google.covered === "none" && "Google Ads"].filter(Boolean);
    if (silent.length > 0) marketing.basis += ` ${silent.join(" and ")} has no spend imported, so the total is the other channel's only.`;
  }
  const cost = (key: string, label: string, b: Basis, kind: LineKind = "cost"): StatementLine => ({ key, label, kind, amount: b.amount, status: b.status, basis: b.basis });
  const lines: StatementLine[] = [net, rto];

  const keptRevenue = money(p.keptRevenue);
  const known = (b: Basis) => b.amount ?? 0;
  const coreBefore: DataStatus[] = [net.status, rto.status, cogs.status, shipping.status, rtoCost.status, fees.status];
  const beforeMarketing = money(keptRevenue - known(cogs) - known(packaging) - known(warehouse) - known(other) - known(shipping) - known(rtoCost) - known(fees));
  const contribution = money(beforeMarketing - known(marketing));
  const beforeStatus = ordersCovered === "none" ? "missing" : combineStatus(coreBefore);
  const status = ordersCovered === "none" ? "missing" : combineStatus([...coreBefore, marketing.status]);

  lines.push({
    key: "kept_revenue",
    label: "Revenue kept",
    kind: "subtotal",
    amount: ordersCovered === "none" ? null : keptRevenue,
    status: combineStatus([net.status, rto.status]),
    basis: "Net revenue less the orders that came back.",
  });
  lines.push(cost("cogs", "Product cost (COGS)", cogs));
  lines.push({
    key: "gross_margin",
    label: "Gross margin",
    kind: "subtotal",
    amount: ordersCovered === "none" ? null : money(keptRevenue - known(cogs)),
    status: combineStatus([net.status, rto.status, cogs.status]),
    basis: cogs.amount === null ? "Product costs are missing, so this is the revenue kept, not a margin." : "Revenue kept less product cost.",
  });
  lines.push(cost("packaging", "Packaging", packaging), cost("warehouse", "Warehouse and handling", warehouse), cost("other", "Other per-order costs", other));
  lines.push(cost("shipping", "Shipping", shipping), cost("rto_cost", "Cost of orders that came back (RTO)", rtoCost), cost("payment_fees", "Payment gateway fees", fees));
  lines.push({
    key: "contribution_before_marketing",
    label: "Contribution before marketing",
    kind: "subtotal",
    amount: ordersCovered === "none" ? null : beforeMarketing,
    status: beforeStatus,
    basis: "Revenue kept less every cost above that is known.",
  });
  lines.push(cost("marketing", "Marketing spend", marketing));
  if (ads.split) lines.push(channel("marketing_meta", "Meta Ads", ads.split.meta), channel("marketing_google", "Google Ads", ads.split.google));
  lines.push({
    key: "contribution",
    label: "Contribution",
    kind: "subtotal",
    amount: ordersCovered === "none" ? null : contribution,
    status,
    basis: "What is left of revenue after the variable costs of selling it and the ad spend.",
  });

  // ── Below contribution ──
  let operatingProfit: number | null = null;
  let profitStatus: DataStatus = "missing";
  if (expenses === null) {
    lines.push({ key: "fixed_expenses", label: "Fixed expenses", kind: "expense", amount: null, status: "missing", basis: "No expenses are entered in Cost Master, so operating profit can't be worked out." });
    lines.push({ key: "operating_profit", label: "Operating profit", kind: "subtotal", amount: null, status: "missing", basis: "Not calculable until fixed expenses are entered. Contribution is not profit." });
  } else {
    lines.push({
      key: "fixed_expenses",
      label: "Fixed expenses",
      kind: "expense",
      amount: expenses.fixed,
      status: "actual",
      basis: expenses.fixed > 0 ? "Entered in Cost Master; a monthly amount is spread evenly over the days of each month." : "No fixed expense applies to this period.",
    });
    if (expenses.other > 0 || expenses.lines.some((line) => !line.isFixed)) {
      lines.push({ key: "other_expenses", label: "Other expenses", kind: "expense", amount: expenses.other, status: "actual", basis: "One-off and occasional spending entered in Cost Master, on the day it happened." });
    }
    operatingProfit = ordersCovered === "none" ? null : money(contribution - expenses.fixed - expenses.other);
    profitStatus = ordersCovered === "none" ? "missing" : combineStatus([status, "actual"]);
    lines.push({
      key: "operating_profit",
      label: "Operating profit",
      kind: "subtotal",
      amount: operatingProfit,
      status: profitStatus,
      basis: "Contribution less fixed and other expenses, before tax, interest and depreciation.",
    });
  }

  lines.push({
    key: "gst",
    label: "GST inside revenue kept",
    kind: "memo",
    amount: p.gst,
    status: "calculated",
    basis: "As printed on the orders. If your prices include GST, this part of revenue belongs to the government, so margins are better than they truly are by about this much. Shown apart, not taken off.",
  });

  const labelled = lines.filter((line) => line.kind !== "memo" && line.kind !== "subtotal" && line.kind !== "part");
  return {
    lines,
    keptRevenue,
    contributionBeforeMarketing: beforeMarketing,
    contribution,
    operatingProfit,
    margin: ratio(contribution, keptRevenue),
    marginBeforeMarketing: ratio(beforeMarketing, keptRevenue),
    breakEvenRoas: beforeMarketing > 0 ? ratio(keptRevenue, beforeMarketing) : null,
    perOrder: p.keptOrders > 0 ? money(contribution / p.keptOrders) : null,
    status,
    profitStatus,
    notIncluded: labelled.filter((line) => line.status === "missing").map((line) => line.label),
    estimated: labelled.filter((line) => line.status === "estimated").map((line) => line.label),
    partial: labelled.filter((line) => line.status === "partial").map((line) => line.label),
  };
}

/**
 * Revenue kept less every cost that is known, before marketing: the same arithmetic as the statement's subtotal, for a figure that
 * has no statement of its own (one day, one kind of payment, one state). A cost that isn't known is simply not in it.
 */
export function contributionBeforeMarketingOf(p: ProfitSummary): number {
  return money(
    p.keptRevenue -
      (p.cogs.actual + p.cogs.estimated) -
      (p.packaging.cost + p.warehouse.cost + p.other.cost) -
      (p.shipping.actual + p.shipping.estimated) -
      (p.rtoCost.actual + p.rtoCost.estimated) -
      (p.paymentFees.actual + p.paymentFees.estimated),
  );
}
