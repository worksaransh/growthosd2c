"use server";

import { revalidatePath } from "next/cache";
import type { CurrentUser } from "@/lib/access/current-user";
import { AccessError } from "@/lib/access/errors";
import type { ActionResult } from "@/lib/access/types";
import { removeThreshold, setThreshold } from "@/lib/alerts/service";
import { requireUser } from "@/lib/session";

// Server Actions can be called by anyone who can send the request, so each one signs the caller in again and the service behind it
// checks what that person may do. Nothing here trusts the screen.

async function run<T>(work: (actor: CurrentUser) => Promise<T>): Promise<ActionResult<T>> {
  const actor = await requireUser();
  try {
    const data = await work(actor);
    // The count beside Alerts in the sidebar is read on every screen, so every screen needs it again.
    revalidatePath("/", "layout");
    return { ok: true, data };
  } catch (error) {
    if (error instanceof AccessError) return { ok: false, error: error.message };
    console.error(error);
    return { ok: false, error: "Something went wrong on our side. Please try again." };
  }
}

const field = (value: unknown, key: string): unknown => (value !== null && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined);

/** Sets or changes one alert's threshold, and checks every alert again so the screen shows what it means. */
export async function setThresholdAction(input: unknown): Promise<ActionResult<{ changed: boolean }>> {
  return run((actor) => setThreshold(actor, String(field(input, "key") ?? ""), field(input, "value")));
}

/** Removes one alert's threshold: it is no longer checked, and an alert it had open is closed. */
export async function removeThresholdAction(input: unknown): Promise<ActionResult<{ changed: boolean }>> {
  return run((actor) => removeThreshold(actor, String(field(input, "key") ?? "")));
}
