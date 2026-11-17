"use server";

import { revalidatePath } from "next/cache";
import { AccessError } from "@/lib/access/errors";
import type { ActionResult } from "@/lib/access/types";
import { saveMonthlyCosts, type EntryInput } from "@/lib/costs/monthly";
import { requireUser } from "@/lib/session";

// A Server Action can be called by anyone who can send the request: it signs the caller in again, and the service checks what they may do.

/** Saves a whole month of bills: lines with an amount are written, lines left empty are removed. */
export async function saveMonthlyCostsAction(input: { month: unknown; entries: unknown }): Promise<ActionResult<{ saved: number; removed: number }>> {
  const actor = await requireUser();
  try {
    const entries = Array.isArray(input?.entries) ? (input.entries as EntryInput[]) : [];
    const result = await saveMonthlyCosts(actor, { month: input?.month, entries });
    // Every screen worked out from costs is worked out again.
    revalidatePath("/", "layout");
    return { ok: true, data: result };
  } catch (error) {
    if (error instanceof AccessError) return { ok: false, error: error.message };
    console.error(error);
    return { ok: false, error: "Something went wrong on our side. Please try again." };
  }
}
