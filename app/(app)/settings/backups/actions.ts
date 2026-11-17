"use server";

import { revalidatePath } from "next/cache";
import { isOwner } from "@/lib/access/permissions";
import type { ActionResult } from "@/lib/access/types";
import { backupNow } from "@/lib/backup/run";
import { requireUser } from "@/lib/session";

// A Server Action can be called by anyone who can send the request, so it signs the caller in again and checks the role itself.

let running = false;

/** Makes a backup now, proves it restores, and says how it went. Only an Owner, and one at a time. */
export async function backUpNowAction(): Promise<ActionResult<{ message: string }>> {
  const user = await requireUser();
  if (!isOwner(user.roles)) return { ok: false, error: "Only an Owner can make a backup from here." };
  if (running) return { ok: false, error: "A backup is already being made. Give it a minute." };
  running = true;
  try {
    const result = await backupNow();
    revalidatePath("/settings/backups");
    if (!result.ok) return { ok: false, error: `The backup failed at "${result.step}": ${result.message}` };
    return { ok: true, data: { message: `Backed up and verified: ${result.record.tables} tables, ${result.record.rows.toLocaleString("en-IN")} rows.` } };
  } finally {
    running = false;
  }
}
