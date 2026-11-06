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
import { requireAccount } from "@/lib/session";

// Each of these signs the caller in again (a Server Action can be called by anyone who can send the request),
// and takes FormData where it takes a password or code: in development Next prints every action's arguments to
// the terminal, and FormData is shown as `{}`.

const text = (value: FormDataEntryValue | null | undefined): string => (typeof value === "string" ? value : "");

async function run<T>(work: (userId: string) => Promise<T>): Promise<ActionResult<T>> {
  const user = await requireAccount();
  try {
    const data = await work(user.id);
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
  return run((userId) => confirmTwoStepSetup(userId, text(form?.get("code"))));
}

export async function disableTwoStepAction(form: FormData): Promise<ActionResult<null>> {
  return run(async (userId) => {
    await disableTwoStep(userId, text(form?.get("password")), text(form?.get("code")));
    return null;
  });
}

export async function regenerateRecoveryCodesAction(form: FormData): Promise<ActionResult<{ recoveryCodes: string[] }>> {
  return run((userId) => regenerateRecoveryCodes(userId, text(form?.get("password")), text(form?.get("code"))));
}
