"use server";

import { revalidatePath } from "next/cache";
import { AccessError } from "@/lib/access/errors";
import type { ActionResult } from "@/lib/access/types";
import { recordShopifyCheck, type CheckResult } from "@/lib/reconciliation/source-check";
import { requireUser } from "@/lib/session";

// A Server Action can be called by anyone who can send the request: it signs the caller in again, and the service checks what they may do.

const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);

/** Compares the dashboard with what Shopify's own report says for a period and keeps the result. */
export async function recordShopifyCheckAction(input: { from: unknown; to: unknown; report: unknown; note: unknown }): Promise<ActionResult<{ results: CheckResult[] }>> {
  const actor = await requireUser();
  try {
    const { results } = await recordShopifyCheck(actor, { from: input?.from, to: input?.to, report: isObject(input?.report) ? input.report : {}, note: input?.note });
    // Every screen that shows a Verified or Mismatch label is worked out again.
    revalidatePath("/", "layout");
    return { ok: true, data: { results } };
  } catch (error) {
    if (error instanceof AccessError) return { ok: false, error: error.message };
    console.error(error);
    return { ok: false, error: "Something went wrong on our side. Please try again." };
  }
}
