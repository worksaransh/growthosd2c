"use server";

import { revalidatePath } from "next/cache";
import type { CurrentUser } from "@/lib/access/current-user";
import { AccessError } from "@/lib/access/errors";
import type { ActionResult } from "@/lib/access/types";
import { deleteExpense, removeCostPeriod, saveExpense, setCost, setProductCosts, type BulkResult, type SetCostResult } from "@/lib/costs/service";
import { requireUser } from "@/lib/session";

// Server Actions can be called by anyone who can send the request, so each one signs the caller in again and the
// services behind them check what that person may do. Nothing here trusts the screen.

async function run<T>(work: (actor: CurrentUser) => Promise<T>): Promise<ActionResult<T>> {
  const actor = await requireUser();
  try {
    const data = await work(actor);
    // The margin screens read the costs too, so they all need to be worked out again.
    revalidatePath("/profitability", "layout");
    return { ok: true, data };
  } catch (error) {
    if (error instanceof AccessError) return { ok: false, error: error.message };
    console.error(error);
    return { ok: false, error: "Something went wrong on our side. Please try again." };
  }
}

const field = (value: unknown, key: string): unknown => (value !== null && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined);

export async function setCostAction(input: unknown): Promise<ActionResult<SetCostResult>> {
  return run((actor) =>
    setCost(actor, {
      costType: field(input, "costType"),
      scope: field(input, "scope"),
      scopeRef: field(input, "scopeRef"),
      amountType: field(input, "amountType"),
      value: field(input, "value"),
      effectiveFrom: field(input, "effectiveFrom"),
      note: field(input, "note"),
    }),
  );
}

// One more than the limit is kept, so a longer list reaches the service and is refused there with a clear message.
const MAX_ROWS = 501;

export async function setProductCostsAction(rows: unknown): Promise<ActionResult<BulkResult>> {
  const list = Array.isArray(rows) ? rows.slice(0, MAX_ROWS).map((row) => ({ sku: field(row, "sku"), value: field(row, "value"), effectiveFrom: field(row, "effectiveFrom") })) : [];
  return run((actor) => setProductCosts(actor, list));
}

export async function removeCostPeriodAction(ruleId: unknown): Promise<ActionResult<null>> {
  return run(async (actor) => {
    await removeCostPeriod(actor, ruleId);
    return null;
  });
}

export async function saveExpenseAction(id: unknown, input: unknown): Promise<ActionResult<{ id: string }>> {
  return run((actor) =>
    saveExpense(actor, id, {
      category: field(input, "category"),
      amount: field(input, "amount"),
      date: field(input, "date"),
      recurrence: field(input, "recurrence"),
      endDate: field(input, "endDate"),
      isFixed: field(input, "isFixed"),
      note: field(input, "note"),
    }),
  );
}

export async function deleteExpenseAction(id: unknown): Promise<ActionResult<null>> {
  return run(async (actor) => {
    await deleteExpense(actor, id);
    return null;
  });
}
