// Turns sales figures into the tiles screens show: the value, the figure for the comparison period, and how far each can be trusted.
import type { DataStatus } from "@/lib/data-status";
import type { DateRange } from "@/lib/date-range";
import type { KpiUnit, Polarity } from "@/lib/format";
import { rangeCoverage, type ImportCoverage, type PeriodCoverage } from "./coverage";
import { aov, cancellationRate, codShare, discountRate, refundRate, upt } from "./formulas";
import type { SalesSummary } from "./sales";

export type KpiItem = {
  key: string;
  label: string;
  unit: KpiUnit;
  polarity: Polarity;
  value: number | null;
  /** The same figure for the period being compared with, or null unless both periods are fully covered by imported data. */
  previous: number | null;
  status: DataStatus;
  /** Why there is no value, shown instead of one. */
  reason?: string;
  href?: string;
};

export type Coverage = PeriodCoverage;

/** How much of a period the imported files cover: all of it, some of it (the ends, or a gap between files), or none. */
export function periodCoverage(range: DateRange, coverage: ImportCoverage): Coverage {
  return rangeCoverage(range, coverage);
}

/** A change between two periods means something only when both are whole: a half-imported month against a full one always looks like a fall. */
export function comparable(covered: Coverage, previousCovered: Coverage): boolean {
  return covered === "complete" && previousCovered === "complete";
}

type Inputs = {
  current: SalesSummary;
  previous: SalesSummary;
  /** How much of the period and of the comparison period the imported orders cover. */
  covered: Coverage;
  previousCovered: Coverage;
};

const NO_ORDERS = "No orders in this period";

/** One tile: absent when the period has no orders at all, labelled "partial" when it's only partly covered. */
function tile(base: Omit<KpiItem, "value" | "previous" | "status">, value: number | null, previous: number | null, inputs: Inputs, exact: DataStatus): KpiItem {
  if (inputs.covered === "none") return { ...base, value: null, previous: null, status: "missing", reason: NO_ORDERS };
  return {
    ...base,
    value,
    // A change against (or from) a period we only half have would be misleading, so there's no comparison unless both are fully covered.
    previous: comparable(inputs.covered, inputs.previousCovered) ? previous : null,
    status: inputs.covered === "complete" ? exact : "partial",
    reason: value === null ? "Not enough orders to work this out" : undefined,
  };
}

/** The tiles for the Revenue screen and the Overview's sales group, by their keys. */
export function salesTiles(inputs: Inputs): Record<string, KpiItem> {
  const { current: c, previous: p } = inputs;
  const t = (base: Omit<KpiItem, "value" | "previous" | "status">, value: number | null, previous: number | null, exact: DataStatus) => tile(base, value, previous, inputs, exact);
  const up = "higher_is_better" as const;
  const down = "lower_is_better" as const;

  return {
    revenue: t({ key: "revenue", label: "Gross revenue", unit: "inr", polarity: up, href: "/revenue" }, c.gross, p.gross, "actual"),
    net_revenue: t({ key: "net_revenue", label: "Net revenue", unit: "inr", polarity: up, href: "/revenue" }, c.netRevenue, p.netRevenue, "calculated"),
    orders: t({ key: "orders", label: "Orders placed", unit: "integer", polarity: up, href: "/orders" }, c.orders, p.orders, "actual"),
    net_orders: t({ key: "net_orders", label: "Orders that stood", unit: "integer", polarity: up, href: "/orders" }, c.netOrders, p.netOrders, "calculated"),
    units: t({ key: "units", label: "Units sold", unit: "integer", polarity: up, href: "/products" }, c.units, p.units, "actual"),
    aov: t({ key: "aov", label: "Average order value", unit: "inr", polarity: up, href: "/orders" }, aov(c.netRevenue, c.netOrders), aov(p.netRevenue, p.netOrders), "calculated"),
    upt: t({ key: "upt", label: "Units per order", unit: "ratio", polarity: up, href: "/orders" }, upt(c.units, c.netOrders), upt(p.units, p.netOrders), "calculated"),
    discounts: t({ key: "discounts", label: "Discounts", unit: "inr", polarity: "neutral", href: "/revenue" }, c.discounts, p.discounts, "actual"),
    discount_rate: t({ key: "discount_rate", label: "Discount rate", unit: "percent", polarity: "neutral", href: "/revenue" }, discountRate(c.discounts, c.gross), discountRate(p.discounts, p.gross), "calculated"),
    cancellations: t({ key: "cancellations", label: "Cancelled orders", unit: "integer", polarity: down, href: "/orders" }, c.cancelledOrders, p.cancelledOrders, "actual"),
    cancellation_rate: t({ key: "cancellation_rate", label: "Cancellation rate", unit: "percent", polarity: down, href: "/orders" }, cancellationRate(c.cancelledOrders, c.orders), cancellationRate(p.cancelledOrders, p.orders), "calculated"),
    refunds: t({ key: "refunds", label: "Refunds", unit: "inr", polarity: down, href: "/revenue" }, c.refunds, p.refunds, "partial"),
    refund_rate: t(
      { key: "refund_rate", label: "Refund rate", unit: "percent", polarity: down, href: "/revenue" },
      refundRate(c.refunds, c),
      refundRate(p.refunds, p),
      "partial",
    ),
    cod_share: t({ key: "cod_share", label: "Cash on delivery", unit: "percent", polarity: "neutral", href: "/orders" }, codShare(c.codOrders, c.netOrders), codShare(p.codOrders, p.netOrders), "calculated"),
  };
}
