"use server";

import { AuthError, CredentialsSignin } from "next-auth";
import { signIn } from "@/auth";

/** What the sign-in form needs to know after a try that didn't get in. (A try that does get in redirects, so it never returns.) */
export type SignInState = "invalid" | "two_step_required" | "invalid_code" | "paused" | "unavailable";

const text = (value: FormDataEntryValue | null): string => (typeof value === "string" ? value : "");

/**
 * Signs in. It takes FormData rather than an object on purpose: in development Next prints every Server
 * Action's arguments to the terminal, and FormData is shown as `{}`, so the password stays out of the log.
 */
export async function signInAction(form: FormData): Promise<{ status: SignInState }> {
  try {
    await signIn("credentials", {
      email: text(form.get("email")),
      password: text(form.get("password")),
      code: text(form.get("code")),
      redirectTo: "/",
    });
  } catch (error) {
    if (error instanceof CredentialsSignin) {
      switch (error.code) {
        case "two_step_required":
          return { status: "two_step_required" };
        case "invalid_code":
          return { status: "invalid_code" };
        case "paused":
          return { status: "paused" };
        default:
          return { status: "invalid" };
      }
    }
    // Anything else Auth.js wraps (the database being down is the usual one) isn't the person's mistake.
    if (error instanceof AuthError) {
      console.error(error);
      return { status: "unavailable" };
    }
    // A successful sign-in redirects by throwing, which has to carry on up to Next.
    throw error;
  }
  return { status: "invalid" };
}
