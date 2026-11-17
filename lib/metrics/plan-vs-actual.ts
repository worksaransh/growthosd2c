// The plan set beside the real figures, month by month. Pure. Three comparisons, each only where both sides exist:
//   Orders              planned orders against orders that were not cancelled
//   Gross order value   planned orders × average order value against the gross product sales ex-GST (engraving apart), as the plan sheet defines it
//   Marketing           planned share of revenue against marketing spend as a share of revenue (shown only when the month's marketing costs are known)
// A plan is labelled Plan and never mixed into an actual. The difference is actual minus plan, and its percent is of the plan.
import type { PnlRow } from "./monthly-pnl";
import type { StoredPlan } from "@/lib/costs/monthly-plan";

export type Compared = { plan: number | null; actual: number | null; difference: number | null; percent: number | null };
export type PlanLine = { key: "orders" | "gross" | "marketing"; label: string; unit: "count" | "money" | "percent"; months: Compared[] };

const r2 = (value: number): number => Math.round(value * 100) / 100;

function compare(plan: number | null, actual: number | null): Compared {
  if (plan === null || actual === null) return { plan, actual, difference: null, percent: null };
  return { plan, actual, difference: r2(actual - plan), percent: plan === 0 ? null : r2(((actual - plan) / plan) * 100) };
}

/** Rows come from `buildMonthlyPnl` for the same months, in the same order. Returns nothing when no month has a plan. */
export function planAgainstActual(months: readonly string[], plans: ReadonlyMap<string, StoredPlan>, rows: readonly PnlRow[]): PlanLine[] {
  if (!months.some((month) => plans.has(`${month}-01`))) return [];
  const row = (key: string) => rows.find((entry) => entry.key === key);
  const orders = row("orders");
  const gross = row("gross");
  const revenue = row("revenue");
  const marketing = row("marketing_total");
  const planOf = (index: number) => plans.get(`${months[index]}-01`) ?? null;

  const ordersLine: PlanLine = {
    key: "orders",
    label: "Orders",
    unit: "count",
    months: months.map((_, i) => compare(planOf(i)?.orders ?? null, orders?.months[i].value ?? null)),
  };
  const grossLine: PlanLine = {
    key: "gross",
    label: "Gross order value (ex-GST)",
    unit: "money",
    months: months.map((_, i) => {
      const plan = planOf(i);
      return compare(plan ? r2(plan.orders * plan.aov) : null, gross?.months[i].value ?? null);
    }),
  };
  const marketingLine: PlanLine = {
    key: "marketing",
    label: "Marketing as a share of revenue",
    unit: "percent",
    months: months.map((_, i) => {
      const planned = planOf(i)?.marketingPercent ?? null;
      const spend = marketing?.months[i].value ?? null;
      const rev = revenue?.months[i].value ?? null;
      return compare(planned, spend !== null && rev !== null && rev !== 0 ? r2((spend / rev) * 100) : null);
    }),
  };
  return [ordersLine, grossLine, ...(marketingLine.months.some((entry) => entry.plan !== null) ? [marketingLine] : [])];
}
