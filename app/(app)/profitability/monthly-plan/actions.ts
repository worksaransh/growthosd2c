"use server";

import { revalidatePath } from "next/cache";
import { AccessError } from "@/lib/access/errors";
import type { ActionResult } from "@/lib/access/types";
import { saveMonthlyPlans, type PlanInput } from "@/lib/costs/monthly-plan";
import { requireUser } from "@/lib/session";

// A Server Action can be called by anyone who can send the request: it signs the caller in again, and the service checks what they may do.

/** Saves the plan for several months. A month with nothing entered loses its plan. */
export async function saveMonthlyPlansAction(input: { months: unknown }): Promise<ActionResult<{ saved: number; removed: number }>> {
  const actor = await requireUser();
  try {
    const months = Array.isArray(input?.months) ? (input.months as PlanInput[]) : [];
    const result = await saveMonthlyPlans(actor, months);
    revalidatePath("/", "layout");
    return { ok: true, data: result };
  } catch (error) {
    if (error instanceof AccessError) return { ok: false, error: error.message };
    console.error(error);
    return { ok: false, error: "Something went wrong on our side. Please try again." };
  }
}
