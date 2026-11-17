// The business's plan for each month: orders, average order value and, optionally, marketing as a share of revenue. A plan is kept apart from everything
// real: the Monthly P&L shows it beside the actual figures, labelled Plan, and works out the difference. A month left empty has no plan (it is removed).
import { AccessError } from "@/lib/access/errors";
import type { CurrentUser } from "@/lib/access/current-user";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { cleanMonth } from "./monthly";

export type PlanActor = Pick<CurrentUser, "id" | "businessId" | "permissions">;

export type PlanInput = { month: unknown; orders?: unknown; aov?: unknown; marketingPercent?: unknown };
export type CleanPlan = { month: string; orders: number; aov: number; marketingPercent: number | null };
export type StoredPlan = Omit<CleanPlan, "month">;

const numberOf = (value: unknown, label: string): number | null => {
  const text = typeof value === "number" ? String(value) : typeof value === "string" ? value.replace(/[,₹%\s]/g, "") : "";
  if (text === "") return null;
  const parsed = Number(text);
  if (!Number.isFinite(parsed)) throw new AccessError(400, `${label} must be a number.`);
  return parsed;
};

/** Checks one month's plan. Null when the month is left empty. Pure. */
export function cleanPlan(input: PlanInput): CleanPlan | null {
  const month = cleanMonth(input.month);
  const orders = numberOf(input.orders, "Orders");
  const aov = numberOf(input.aov, "Average order value");
  const marketing = numberOf(input.marketingPercent, "Marketing percent");
  if (orders === null && aov === null && marketing === null) return null;
  if (orders === null || aov === null) throw new AccessError(400, `${month.slice(0, 7)}: enter both the orders and the average order value, or leave the month empty.`);
  if (!Number.isInteger(orders) || orders < 0 || orders > 10_000_000) throw new AccessError(400, `${month.slice(0, 7)}: orders must be a whole number, zero or more.`);
  if (aov < 0 || aov > 10_000_000) throw new AccessError(400, `${month.slice(0, 7)}: the average order value must be zero or more.`);
  if (marketing !== null && (marketing < 0 || marketing > 1000)) throw new AccessError(400, `${month.slice(0, 7)}: marketing percent must be between 0 and 1000.`);
  return { month, orders, aov: Math.round(aov * 100) / 100, marketingPercent: marketing === null ? null : Math.round(marketing * 100) / 100 };
}

const asDate = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);

/** The plan of each of the given months ("2026-09-01"), by month. */
export async function plansFor(businessId: string, months: readonly string[]): Promise<Map<string, StoredPlan>> {
  const result = new Map<string, StoredPlan>();
  if (months.length === 0) return result;
  const rows = await db.monthlyPlan.findMany({ where: { businessId, month: { in: months.map(asDate) } } });
  for (const row of rows) result.set(row.month.toISOString().slice(0, 10), { orders: row.orders, aov: Number(row.aov), marketingPercent: row.marketingPercent === null ? null : Number(row.marketingPercent) });
  return result;
}

/** Saves the plan for several months at once, all or nothing. A month with nothing entered loses its plan. Written to the activity log. */
export async function saveMonthlyPlans(actor: PlanActor, inputs: readonly PlanInput[]): Promise<{ saved: number; removed: number }> {
  if (!actor.permissions.includes("manage.costs")) throw new AccessError(403, "Your role can't change the plan. Ask an Owner, an Admin or someone in Finance.");
  const seen = new Set<string>();
  const clean: CleanPlan[] = [];
  const empty: string[] = [];
  for (const raw of inputs) {
    const month = cleanMonth(raw?.month);
    if (seen.has(month)) throw new AccessError(400, "A month was sent twice.");
    seen.add(month);
    const plan = cleanPlan(raw);
    if (plan) clean.push(plan);
    else empty.push(month);
  }
  return db.$transaction(async (tx) => {
    const before = await tx.monthlyPlan.findMany({ where: { businessId: actor.businessId, month: { in: [...clean.map((plan) => plan.month), ...empty].map(asDate) } } });
    const beforeBy = new Map(before.map((row) => [row.month.toISOString().slice(0, 10), `${row.orders} orders at ₹${Number(row.aov)}`]));
    const changes: Record<string, { before: string | null; after: string | null }> = {};
    for (const plan of clean) {
      const data = { orders: plan.orders, aov: plan.aov, marketingPercent: plan.marketingPercent };
      await tx.monthlyPlan.upsert({
        where: { businessId_month: { businessId: actor.businessId, month: asDate(plan.month) } },
        create: { businessId: actor.businessId, month: asDate(plan.month), createdById: actor.id, ...data },
        update: data,
      });
      const after = `${plan.orders} orders at ₹${plan.aov}`;
      if (beforeBy.get(plan.month) !== after) changes[plan.month.slice(0, 7)] = { before: beforeBy.get(plan.month) ?? null, after };
    }
    const toRemove = empty.filter((month) => beforeBy.has(month));
    if (toRemove.length > 0) {
      await tx.monthlyPlan.deleteMany({ where: { businessId: actor.businessId, month: { in: toRemove.map(asDate) } } });
      for (const month of toRemove) changes[month.slice(0, 7)] = { before: beforeBy.get(month) ?? null, after: null };
    }
    if (Object.keys(changes).length > 0) {
      await recordAudit(tx, { userId: actor.id, businessId: actor.businessId, action: "plan.monthly_set", entity: "monthly_plan", entityId: "plan", after: { changes } });
    }
    return { saved: clean.length, removed: toRemove.length };
  });
}
