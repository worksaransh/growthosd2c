// Turns the statement for a period and the one to compare with into the tiles the profitability screens show: the value, the change,
// and how far each can be trusted. A change is shown only when both statements are whole (no cost missing or partly known, every
// order and ad day covered): otherwise a half-costed month against a fully costed one would always look like a swing.
import type { DataStatus } from "@/lib/data-status";
import type { KpiItem } from "./kpis";
import type { Statement } from "./profit-statement";

type Base = Omit<KpiItem, "value" | "previous" | "status">;

export type ProfitTileInputs = {
  current: Statement;
  previous: Statement;
  /** No orders in the period: there is nothing to work out. */
  noOrders: boolean;
};

const up = "higher_is_better" as const;
const down = "lower_is_better" as const;

const whole = (status: DataStatus): boolean => status !== "partial" && status !== "missing";
const statusOf = (statement: Statement, key: string): DataStatus => statement.lines.find((line) => line.key === key)?.status ?? "missing";
const amountOf = (statement: Statement, key: string): number | null => statement.lines.find((line) => line.key === key)?.amount ?? null;

/** The tiles for the three profitability screens, by key. */
export function profitTiles({ current: c, previous: p, noOrders }: ProfitTileInputs): Record<string, KpiItem> {
  const comparable = whole(c.status) && whole(p.status);
  const NO_ORDERS = "No orders in this period";
  // With no product cost for any SKU a margin would only repeat the revenue (a margin of 100%), however clearly it were labelled, so those tiles
  // show nothing and say what is needed. The statement table still shows the walk, with what is missing marked on every line.
  const costsMissing = !noOrders && c.keptRevenue > 0 && statusOf(c, "cogs") === "missing";
  const NEEDS_COSTS = "Product costs aren't set, so this would only repeat the revenue. Set them in Cost Master.";

  const tile = (base: Base, value: number | null, previous: number | null, status: DataStatus, why = "Not enough to work this out", needsProductCosts = false): KpiItem => {
    if (noOrders) return { ...base, value: null, previous: null, status: "missing", reason: NO_ORDERS };
    if (needsProductCosts && costsMissing) return { ...base, value: null, previous: null, status: "missing", reason: NEEDS_COSTS };
    return { ...base, value, previous: comparable ? previous : null, status, reason: value === null ? why : undefined };
  };
  const line = (key: string, label: string, unit: KpiItem["unit"], polarity: KpiItem["polarity"], href: string): KpiItem =>
    tile({ key, label, unit, polarity, href }, amountOf(c, key), amountOf(p, key), statusOf(c, key), "Missing: see what is not included below");

  const margin = "/profitability/contribution-margin";
  return {
    kept_revenue: tile({ key: "kept_revenue", label: "Revenue kept", unit: "inr", polarity: up, href: margin }, c.keptRevenue, p.keptRevenue, statusOf(c, "kept_revenue")),
    contribution: tile({ key: "contribution", label: "Contribution", unit: "inr", polarity: up, href: margin }, c.contribution, p.contribution, c.status, undefined, true),
    margin: tile({ key: "margin", label: "Contribution margin", unit: "percent", polarity: up, href: margin }, c.margin, p.margin, c.status, "No revenue was kept in this period", true),
    before_marketing: tile({ key: "before_marketing", label: "Contribution before marketing", unit: "inr", polarity: up, href: margin }, c.contributionBeforeMarketing, p.contributionBeforeMarketing, statusOf(c, "contribution_before_marketing"), undefined, true),
    margin_before: tile({ key: "margin_before", label: "Margin before marketing", unit: "percent", polarity: up, href: margin }, c.marginBeforeMarketing, p.marginBeforeMarketing, statusOf(c, "contribution_before_marketing"), "No revenue was kept in this period", true),
    break_even_roas: tile(
      { key: "break_even_roas", label: "Break-even ROAS", unit: "ratio", polarity: down, href: margin },
      c.breakEvenRoas,
      p.breakEvenRoas,
      statusOf(c, "contribution_before_marketing"),
      "Contribution before marketing isn't positive, so no ad spend can pay for itself",
      true,
    ),
    per_order: tile({ key: "per_order", label: "Contribution per order", unit: "inr", polarity: up, href: margin }, c.perOrder, p.perOrder, c.status, "No order was kept in this period", true),
    marketing: line("marketing", "Marketing spend", "inr", "neutral", margin),
    rto_revenue: line("rto_revenue", "Revenue lost to RTO", "inr", down, "/operations/rto"),
    cogs: line("cogs", "Product cost", "inr", "neutral", "/profitability/product-profitability"),
    shipping: line("shipping", "Shipping cost", "inr", "neutral", "/operations/shipping"),
    payment_fees: line("payment_fees", "Payment gateway fees", "inr", "neutral", "/payments/gateway-fees"),
    operating_profit: tile(
      { key: "operating_profit", label: "Operating profit", unit: "inr", polarity: up, href: "/profitability/pnl" },
      c.operatingProfit,
      p.operatingProfit,
      c.profitStatus,
      "Not calculable until expenses are entered in Cost Master",
      true,
    ),
  };
}
