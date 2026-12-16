import { cache } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { preferredBrand } from "@/lib/access/brand-cookie";
import { checkSession, type CurrentUser } from "@/lib/access/current-user";

const sessionCheck = cache(async () => checkSession(await auth(), await preferredBrand()));

/**
 * The signed-in user, or a redirect: to /login with no session, to a "session ended" page when the
 * account was disabled or its password changed, to the change-password screen while a temporary
 * password is still in use, and to the two-step setup screen when an Owner requires it and this account
 * hasn't set it up. Cached per request, so layouts and pages can both call it.
 */
export const requireUser = cache(async (): Promise<CurrentUser> => {
  const user = await requireAccount();
  if (user.mustChangePassword) redirect("/account/password");
  if (user.mustSetUpTwoStep) redirect("/account/two-step");
  return user;
});

/** Like `requireUser`, but without those two redirects: for the change-password and two-step screens themselves. */
export const requireAccount = cache(async (): Promise<CurrentUser> => {
  const check = await sessionCheck();
  if (check.status === "signed_out") redirect("/login");
  if (check.status === "ended") redirect(`/session-ended?reason=${check.reason}`);
  return check.user;
});
