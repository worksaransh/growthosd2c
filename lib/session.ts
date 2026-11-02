import { cache } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { checkSession, type CurrentUser } from "@/lib/access/current-user";

const sessionCheck = cache(async () => checkSession(await auth()));

/**
 * The signed-in user, or a redirect: to /login with no session, to a "session ended" page when the
 * account was disabled or its password changed, and to the change-password screen while a temporary
 * password is still in use. Cached per request, so layouts and pages can both call it.
 */
export const requireUser = cache(async (): Promise<CurrentUser> => {
  const user = await requireAccount();
  if (user.mustChangePassword) redirect("/account/password");
  return user;
});

/** Like `requireUser`, but without the change-password redirect: for the change-password screen itself. */
export const requireAccount = cache(async (): Promise<CurrentUser> => {
  const check = await sessionCheck();
  if (check.status === "signed_out") redirect("/login");
  if (check.status === "ended") redirect(`/session-ended?reason=${check.reason}`);
  return check.user;
});
