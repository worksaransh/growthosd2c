// A made-up set of costs for the sample shop (product costs that change once, packaging that changes once, a channel that packs
// differently, percentage and estimate rules, expenses of every kind), and the contribution each order of the sample earned
// worked out here, independently of the SQL: the order by order logic is written out again in plain TypeScript from the
// definitions in docs/metric-definitions.md, so the database queries can be checked against it.
import type { ProfitSummary } from "@/lib/metrics/profitability";
import { SAMPLE_PRODUCTS } from "./catalog";
import type { SampleTransaction } from "./payu";
import type { SampleShipment } from "./prozo";
import type { SampleOrder } from "./shopify";
import { istDay, money } from "./time";

const BASE = "2000-01-01";

export type SampleRule = {
  type: "cogs" | "packaging" | "warehouse" | "other" | "shipping" | "reverse_shipping" | "cod_fee" | "payment_fee";
  scope: "global" | "sku" | "channel";
  ref: string | null;
  amountType: "fixed" | "percentage";
  value: number;
  from: string;
  to: string | null;
};

const sku = (product: (typeof SAMPLE_PRODUCTS)[number], value: number, from: string, to: string | null): SampleRule => ({ type: "cogs", scope: "sku", ref: product.sku, amountType: "fixed", value, from, to });

/** Product costs (one SKU's rises on 1 Oct), packaging that goes up on 15 Oct with a channel that needs none, and the estimates. */
export const SAMPLE_RULES: SampleRule[] = [
  ...SAMPLE_PRODUCTS.map((product) => (product.sku === "PEN-GEL-BLU" ? sku(product, product.cost, BASE, "2026-09-30") : sku(product, product.cost, BASE, null))),
  sku(SAMPLE_PRODUCTS.find((product) => product.sku === "PEN-GEL-BLU")!, 70, "2026-10-01", null),
  { type: "packaging", scope: "global", ref: null, amountType: "fixed", value: 12, from: BASE, to: "2026-10-14" },
  { type: "packaging", scope: "global", ref: null, amountType: "fixed", value: 14, from: "2026-10-15", to: null },
  { type: "packaging", scope: "channel", ref: "shopify_draft_order", amountType: "fixed", value: 0, from: BASE, to: null },
  { type: "warehouse", scope: "global", ref: null, amountType: "percentage", value: 1.5, from: BASE, to: null },
  { type: "other", scope: "global", ref: null, amountType: "fixed", value: 3, from: "2026-10-01", to: null },
  { type: "shipping", scope: "global", ref: null, amountType: "fixed", value: 70, from: BASE, to: null },
  { type: "reverse_shipping", scope: "global", ref: null, amountType: "fixed", value: 60, from: BASE, to: null },
  { type: "cod_fee", scope: "global", ref: null, amountType: "fixed", value: 35, from: BASE, to: null },
  { type: "payment_fee", scope: "global", ref: null, amountType: "percentage", value: 2, from: BASE, to: null },
];

export type SampleExpense = { category: string; amount: number; date: string; endDate: string | null; recurrence: "once" | "monthly"; isFixed: boolean };

export const SAMPLE_EXPENSES: SampleExpense[] = [
  { category: "Rent", amount: 45000, date: "2026-08-01", endDate: null, recurrence: "monthly", isFixed: true },
  { category: "Salaries", amount: 120000, date: "2026-08-15", endDate: null, recurrence: "monthly", isFixed: true },
  { category: "Software and tools", amount: 8000, date: "2026-09-01", endDate: "2026-10-20", recurrence: "monthly", isFixed: true },
  { category: "Photoshoot", amount: 30000, date: "2026-10-12", endDate: null, recurrence: "once", isFixed: false },
];

// ── The rules, applied the long way ────────────────────────────────────────────────────────────

const same = (a: string | null, b: string | null) => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();
const inForce = (rule: SampleRule, day: string) => rule.from <= day && (rule.to === null || rule.to >= day);

/** The rule for one of the per-order costs: the sales channel's own, else the store-wide one, as in force on the day the order was placed. */
function orderRule(rules: readonly SampleRule[], type: SampleRule["type"], day: string, channel: string): SampleRule | null {
  const live = rules.filter((rule) => rule.type === type && inForce(rule, day));
  return live.find((rule) => rule.scope === "channel" && same(rule.ref, channel)) ?? live.find((rule) => rule.scope === "global") ?? null;
}

/** The product cost rule for a SKU on a day: the SKU's own, else the store-wide one. */
function productRule(rules: readonly SampleRule[], skuName: string | null, day: string): SampleRule | null {
  const live = rules.filter((rule) => rule.type === "cogs" && inForce(rule, day));
  return (skuName === null ? undefined : live.find((rule) => rule.scope === "sku" && same(rule.ref, skuName))) ?? live.find((rule) => rule.scope === "global") ?? null;
}

const amountOf = (rule: SampleRule | null, base: number): number | null => (rule === null ? null : rule.amountType === "fixed" ? rule.value : (rule.value / 100) * base);

// ── One order ──────────────────────────────────────────────────────────────────────────────────

export type TruthLine = { sku: string; title: string; quantity: number; lineValue: number; cost: number | null; scope: "sku" | "global" | null };

export type OrderTruth = {
  number: number;
  day: string;
  stood: boolean;
  rto: boolean;
  kept: boolean;
  paymentType: "cod" | "prepaid";
  netRevenue: number;
  keptRevenue: number;
  rtoRevenue: number;
  keptTax: number;
  lines: TruthLine[];
  lineValue: number;
  units: number;
  packaging: number;
  warehouse: number;
  other: number;
  packMissing: boolean;
  whMissing: boolean;
  othMissing: boolean;
  parcels: number;
  costedParcels: number;
  shipActual: number;
  shipEstimated: number;
  shipEstimateBasis: boolean;
  shipMissing: boolean;
  feePayments: number;
  feeActual: number;
  feeEstimated: number;
  feeApplies: boolean;
  feeEstimateBasis: boolean;
  feeMissing: boolean;
};

export type SampleReports = {
  orders: readonly SampleOrder[];
  /** Left empty, a shipments report was never imported. */
  shipments: readonly SampleShipment[];
  /** Left empty, a PayU transactions report was never imported. */
  transactions: readonly SampleTransaction[];
  rules: readonly SampleRule[];
};

const refOf = (ref: string) => ref.replace(/^#+/, "").trim().toLowerCase();

export function orderTruth(order: SampleOrder, reports: SampleReports): OrderTruth {
  const day = istDay(order.createdAt);
  const stood = order.cancelledAt === null;
  const gross = money(order.lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0));
  const itemsValue = Math.max(gross - order.discount, 0);
  const refundCounted = stood ? Math.min(order.refunded, itemsValue) : 0;
  const netRevenue = stood ? gross - order.discount - refundCounted : 0;

  const parcels = reports.shipments.filter((parcel) => refOf(parcel.orderRef) === String(order.number));
  const rto = stood && parcels.some((parcel) => parcel.status === "rto");
  const kept = stood && !rto;
  const costedParcels = parcels.length; // every sample parcel carries a charge
  const payments = reports.transactions.filter((txn) => txn.status === "success" && txn.orderNumber === order.number);
  const feePayments = payments.filter((txn) => txn.fee !== null).length;

  const lines: TruthLine[] = order.lines.map((line) => {
    const lineValue = line.unitPrice * line.quantity - line.discount;
    const rule = productRule(reports.rules, line.product.sku, day);
    const cost = rule === null ? null : rule.amountType === "fixed" ? rule.value * line.quantity : (rule.value / 100) * lineValue;
    return { sku: line.product.sku, title: line.product.title, quantity: line.quantity, lineValue, cost, scope: rule === null ? null : rule.scope === "sku" ? "sku" : "global" };
  });

  const channel = order.source;
  const per = (type: SampleRule["type"], base: number) => amountOf(orderRule(reports.rules, type, day, channel), base);
  const pack = per("packaging", itemsValue);
  const wh = per("warehouse", itemsValue);
  const oth = per("other", itemsValue);
  const shipRule = per("shipping", itemsValue);
  const revRule = per("reverse_shipping", itemsValue);
  const codRule = per("cod_fee", order.total);
  const feeRule = per("payment_fee", order.total);

  const noParcelCost = stood && costedParcels === 0;
  const feeApplies = stood && order.paymentType === "prepaid";
  return {
    number: order.number,
    day,
    stood,
    rto,
    kept,
    paymentType: order.paymentType,
    netRevenue,
    keptRevenue: kept ? netRevenue : 0,
    rtoRevenue: rto ? netRevenue : 0,
    keptTax: kept ? order.taxes : 0,
    lines,
    lineValue: lines.reduce((sum, line) => sum + line.lineValue, 0),
    units: lines.reduce((sum, line) => sum + line.quantity, 0),
    packaging: stood ? (pack ?? 0) : 0,
    warehouse: stood ? (wh ?? 0) : 0,
    other: stood ? (oth ?? 0) : 0,
    packMissing: stood && pack === null,
    whMissing: stood && wh === null,
    othMissing: stood && oth === null,
    parcels: parcels.length,
    costedParcels,
    shipActual: costedParcels > 0 ? parcels.reduce((sum, parcel) => sum + parcel.total, 0) : 0,
    shipEstimated: noParcelCost ? (shipRule ?? 0) + (rto ? (revRule ?? 0) : 0) + (order.paymentType === "cod" ? (codRule ?? 0) : 0) : 0,
    shipEstimateBasis: noParcelCost && shipRule !== null,
    shipMissing: noParcelCost && shipRule === null,
    feePayments,
    feeActual: feePayments > 0 ? payments.reduce((sum, txn) => sum + (txn.fee ?? 0) + (txn.tax ?? 0), 0) : 0,
    feeEstimated: feeApplies && feePayments === 0 ? (feeRule ?? 0) : 0,
    feeApplies,
    feeEstimateBasis: feeApplies && feePayments === 0 && feeRule !== null,
    feeMissing: feeApplies && feePayments === 0 && feeRule === null,
  };
}

const inRange = (day: string, from: string, to: string) => day >= from && day <= to;

/** Every order placed from `from` to `to` (India days, both included), worked out the long way. */
export function ordersTruth(reports: SampleReports, from: string, to: string): OrderTruth[] {
  return reports.orders.filter((order) => inRange(istDay(order.createdAt), from, to)).map((order) => orderTruth(order, reports));
}

const sum = <T>(items: readonly T[], pick: (item: T) => number): number => items.reduce((total, item) => total + pick(item), 0);
const count = <T>(items: readonly T[], test: (item: T) => boolean): number => items.filter(test).length;

/** What a set of orders earned and cost, in the same shape as the database query, to the paisa. */
export function summarizeTruth(orders: readonly OrderTruth[]): ProfitSummary {
  const stood = orders.filter((order) => order.stood);
  const keptLines = stood.filter((order) => order.kept).flatMap((order) => order.lines);
  const notRto = orders.filter((order) => !order.rto);
  const onlyRto = orders.filter((order) => order.rto);
  return {
    orders: stood.length,
    keptOrders: count(orders, (order) => order.kept),
    rtoOrders: onlyRto.length,
    parcelOrders: count(orders, (order) => order.stood && order.parcels > 0),
    units: sum(orders.filter((order) => order.kept), (order) => order.units),
    netRevenue: money(sum(orders, (order) => order.netRevenue)),
    rtoRevenue: money(sum(orders, (order) => order.rtoRevenue)),
    keptRevenue: money(sum(orders, (order) => order.keptRevenue)),
    gst: money(sum(orders, (order) => order.keptTax)),
    cogs: {
      actual: money(sum(keptLines.filter((line) => line.scope === "sku"), (line) => line.cost ?? 0)),
      estimated: money(sum(keptLines.filter((line) => line.scope === "global"), (line) => line.cost ?? 0)),
      uncostedValue: money(sum(keptLines.filter((line) => line.scope === null), (line) => line.lineValue)),
      baseValue: money(sum(keptLines, (line) => line.lineValue)),
      unitsCosted: sum(keptLines.filter((line) => line.scope !== null), (line) => line.quantity),
      units: sum(keptLines, (line) => line.quantity),
    },
    packaging: { cost: money(sum(orders, (order) => order.packaging)), ordersWithout: count(orders, (order) => order.packMissing) },
    warehouse: { cost: money(sum(orders, (order) => order.warehouse)), ordersWithout: count(orders, (order) => order.whMissing) },
    other: { cost: money(sum(orders, (order) => order.other)), ordersWithout: count(orders, (order) => order.othMissing) },
    shipping: {
      actual: money(sum(notRto, (order) => order.shipActual)),
      estimated: money(sum(notRto, (order) => order.shipEstimated)),
      actualOrders: count(notRto, (order) => order.costedParcels > 0),
      estimatedOrders: count(notRto, (order) => order.shipEstimateBasis),
      missingOrders: count(notRto, (order) => order.shipMissing),
    },
    rtoCost: {
      actual: money(sum(onlyRto, (order) => order.shipActual)),
      estimated: money(sum(onlyRto, (order) => order.shipEstimated)),
      actualOrders: count(onlyRto, (order) => order.costedParcels > 0),
      estimatedOrders: count(onlyRto, (order) => order.shipEstimateBasis),
      missingOrders: count(onlyRto, (order) => order.shipMissing),
    },
    paymentFees: {
      actual: money(sum(orders, (order) => order.feeActual)),
      estimated: money(sum(orders, (order) => order.feeEstimated)),
      orders: count(orders, (order) => order.feeApplies),
      actualOrders: count(orders, (order) => order.feeApplies && order.feePayments > 0),
      estimatedOrders: count(orders, (order) => order.feeEstimateBasis),
      missingOrders: count(orders, (order) => order.feeMissing),
    },
  };
}

export type ProductTruth = {
  key: string;
  units: number;
  returnedUnits: number;
  revenue: number;
  cogs: number;
  cogsEstimated: number;
  uncostedValue: number;
  packaging: number;
  shipping: number;
  rtoCost: number;
  paymentFees: number;
  contribution: number;
};

/**
 * Contribution by SKU, before marketing: revenue and each per-order cost shared among an order's lines by what each line sold for.
 * A cancelled order has no revenue and no product cost, but the costs it still had (a gateway fee, a parcel) go to its products.
 */
export function productsTruth(orders: readonly OrderTruth[]): ProductTruth[] {
  const rows = new Map<string, Omit<ProductTruth, "contribution">>();
  for (const order of orders) {
    for (const line of order.lines) {
      const row = rows.get(line.sku) ?? { key: line.sku, units: 0, returnedUnits: 0, revenue: 0, cogs: 0, cogsEstimated: 0, uncostedValue: 0, packaging: 0, shipping: 0, rtoCost: 0, paymentFees: 0 };
      const share = order.lineValue > 0 ? line.lineValue / order.lineValue : order.units > 0 ? line.quantity / order.units : 0;
      if (order.kept) {
        row.units += line.quantity;
        row.cogs += line.scope === "sku" ? (line.cost ?? 0) : 0;
        row.cogsEstimated += line.scope === "global" ? (line.cost ?? 0) : 0;
        row.uncostedValue += line.scope === null ? line.lineValue : 0;
      } else if (order.rto) {
        row.returnedUnits += line.quantity;
      }
      row.revenue += share * order.keptRevenue;
      row.packaging += share * (order.packaging + order.warehouse + order.other);
      row.shipping += order.rto ? 0 : share * (order.shipActual + order.shipEstimated);
      row.rtoCost += order.rto ? share * (order.shipActual + order.shipEstimated) : 0;
      row.paymentFees += share * (order.feeActual + order.feeEstimated);
      rows.set(line.sku, row);
    }
  }
  return [...rows.values()]
    .map((row): ProductTruth => {
      const rounded = { ...row, revenue: money(row.revenue), cogs: money(row.cogs), cogsEstimated: money(row.cogsEstimated), uncostedValue: money(row.uncostedValue), packaging: money(row.packaging), shipping: money(row.shipping), rtoCost: money(row.rtoCost), paymentFees: money(row.paymentFees) };
      return { ...rounded, contribution: money(row.revenue - row.cogs - row.cogsEstimated - row.packaging - row.shipping - row.rtoCost - row.paymentFees) };
    })
    .sort((a, b) => b.revenue - a.revenue || a.key.localeCompare(b.key));
}
