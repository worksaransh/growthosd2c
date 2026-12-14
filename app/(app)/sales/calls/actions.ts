"use server";

import { revalidatePath } from "next/cache";
import { AccessError } from "@/lib/access/errors";
import type { ActionResult } from "@/lib/access/types";
import { logCall } from "@/lib/leads/leads";
import { assignLeads, autoAssign } from "@/lib/leads/team";
import { requireUser } from "@/lib/session";

// Signs the caller in again and lets the service decide what they may do; nothing here trusts the screen.
export async function logCallAction(input: unknown): Promise<ActionResult<{ saved: true }>> {
  const actor = await requireUser();
  try {
    await logCall(actor, input);
    revalidatePath("/sales/calls");
    return { ok: true, data: { saved: true } };
  } catch (error) {
    if (error instanceof AccessError) return { ok: false, error: error.message };
    console.error(error);
    return { ok: false, error: "Something went wrong on our side. Please try again." };
  }
}

export async function assignLeadAction(input: unknown): Promise<ActionResult<{ count: number }>> {
  const actor = await requireUser();
  try {
    const { count } = await assignLeads(actor, input);
    revalidatePath("/sales/calls");
    return { ok: true, data: { count } };
  } catch (error) {
    if (error instanceof AccessError) return { ok: false, error: error.message };
    console.error(error);
    return { ok: false, error: "Something went wrong on our side. Please try again." };
  }
}

export async function autoAssignAction(input: unknown): Promise<ActionResult<{ count: number }>> {
  const actor = await requireUser();
  try {
    const { count } = await autoAssign(actor, input);
    revalidatePath("/sales/calls");
    return { ok: true, data: { count } };
  } catch (error) {
    if (error instanceof AccessError) return { ok: false, error: error.message };
    console.error(error);
    return { ok: false, error: "Something went wrong on our side. Please try again." };
  }
}
