"use server";

import { revalidatePath } from "next/cache";
import { AccessError } from "@/lib/access/errors";
import {
  beginTwoStepSetup,
  confirmTwoStepSetup,
  disableTwoStep,
  regenerateRecoveryCodes,
  type TwoStepSetup,
} from "@/lib/access/two-step";
import type { ActionResult } from "@/lib/access/types";
import { unstable_update } from "@/auth";
import { makeResync } from "@/lib/access/session-policy";
import { db } from "@/lib/db";
import { requireAccount } from "@/lib/session";

// Each of these signs the caller in again (a Server Action can be called by anyone who can send the request),
// and takes FormData where it takes a password or code: in development Next prints every action's arguments to
// the terminal, and FormData is shown as `{}`.

const text = (value: FormDataEntryValue | null | undefined): string => (typeof value === "string" ? value : "");

/**
 * Turning two-step on or off, or replacing the recovery codes, ends every session of the account (its session version went up). This one,
 * which made the change, takes the new version, with a proof the server makes here. If this fails the person is simply asked to sign in again.
 */
async function keepThisSession(userId: string): Promise<void> {
  try {
    const row = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { sessionVersion: true } });
    await unstable_update({ resync: makeResync(userId, row.sessionVersion) } as never);
  } catch (error) {
    console.error("Couldn't re-stamp the session after a security change; the person will be asked to sign in again.", error instanceof Error ? error.message : error);
  }
}

async function run<T>(work: (userId: string) => Promise<T>, endsOtherSessions = false): Promise<ActionResult<T>> {
  const user = await requireAccount();
  try {
    const data = await work(user.id);
    if (endsOtherSessions) await keepThisSession(user.id);
    revalidatePath("/account/two-step");
    return { ok: true, data };
  } catch (error) {
    if (error instanceof AccessError) return { ok: false, error: error.message };
    console.error(error);
    return { ok: false, error: "Something went wrong on our side. Please try again." };
  }
}

export async function startTwoStepSetupAction(form: FormData): Promise<ActionResult<TwoStepSetup>> {
  return run((userId) => beginTwoStepSetup(userId, text(form?.get("password"))));
}

export async function confirmTwoStepSetupAction(form: FormData): Promise<ActionResult<{ recoveryCodes: string[] }>> {
  return run((userId) => confirmTwoStepSetup(userId, text(form?.get("code"))), true);
}

export async function disableTwoStepAction(form: FormData): Promise<ActionResult<null>> {
  return run(async (userId) => {
    await disableTwoStep(userId, text(form?.get("password")), text(form?.get("code")));
    return null;
  }, true);
}

export async function regenerateRecoveryCodesAction(form: FormData): Promise<ActionResult<{ recoveryCodes: string[] }>> {
  return run((userId) => regenerateRecoveryCodes(userId, text(form?.get("password")), text(form?.get("code"))), true);
}
