"use server";

import { revalidatePath } from "next/cache";
import { AccessError } from "@/lib/access/errors";
import type { ActionResult } from "@/lib/access/types";
import { createSchedule, deleteSchedule, sendScheduleNow, setScheduleActive } from "@/lib/reports/deliver";
import { requireUser } from "@/lib/session";

// Each action signs the person in again and lets the service decide; nothing here trusts the screen.
async function run<T>(work: (actor: Awaited<ReturnType<typeof requireUser>>) => Promise<T>): Promise<ActionResult<T>> {
  const actor = await requireUser();
  try {
    const data = await work(actor);
    revalidatePath("/reports");
    return { ok: true, data };
  } catch (error) {
    if (error instanceof AccessError) return { ok: false, error: error.message };
    console.error(error);
    return { ok: false, error: "Something went wrong on our side. Please try again." };
  }
}

export async function createScheduleAction(input: unknown) {
  return run((actor) => createSchedule(actor, input));
}
export async function deleteScheduleAction(id: string) {
  return run((actor) => deleteSchedule(actor, id));
}
export async function toggleScheduleAction(id: string, active: boolean) {
  return run((actor) => setScheduleActive(actor, id, active));
}
export async function sendNowAction(id: string) {
  return run((actor) => sendScheduleNow(actor, id));
}
