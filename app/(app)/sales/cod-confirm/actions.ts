"use server";

import { revalidatePath } from "next/cache";
import { AccessError } from "@/lib/access/errors";
import type { ActionResult } from "@/lib/access/types";
import { logOrderCall } from "@/lib/leads/cod-confirm";
import { requireUser } from "@/lib/session";

// Signs the caller in again and lets the service decide what they may do; nothing here trusts the screen.
export async function logOrderCallAction(input: unknown): Promise<ActionResult<{ saved: true }>> {
  const actor = await requireUser();
  try {
    await logOrderCall(actor, input);
    revalidatePath("/sales/cod-confirm");
    return { ok: true, data: { saved: true } };
  } catch (error) {
    if (error instanceof AccessError) return { ok: false, error: error.message };
    console.error(error);
    return { ok: false, error: "Something went wrong on our side. Please try again." };
  }
}
