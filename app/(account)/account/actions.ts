"use server";

import { signOut } from "@/auth";
import { changeOwnPassword } from "@/lib/access/accounts";
import { AccessError } from "@/lib/access/errors";
import type { ActionResult } from "@/lib/access/types";
import { requireAccount } from "@/lib/session";

const text = (value: FormDataEntryValue | null): string => (typeof value === "string" ? value : "");

/**
 * Changes the signed-in person's own password. The change ends every session signed in before it,
 * this one included, so on success they are signed out and asked to sign in with the new password.
 *
 * It takes FormData rather than an object on purpose: in development Next prints every Server Action's
 * arguments to the terminal, and FormData is shown as `{}`, so the passwords stay out of the log.
 */
export async function changePasswordAction(form: FormData): Promise<ActionResult<null>> {
  const user = await requireAccount();
  try {
    await changeOwnPassword(user.id, text(form?.get("current")), text(form?.get("next")));
  } catch (error) {
    if (error instanceof AccessError) return { ok: false, error: error.message };
    console.error(error);
    return { ok: false, error: "Something went wrong on our side. Please try again." };
  }
  await signOut({ redirectTo: "/login?notice=password-changed" });
  return { ok: true, data: null };
}
