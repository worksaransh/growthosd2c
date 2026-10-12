import { cache } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/auth";

/** The signed-in user, or a redirect to /login. Cached per request, so layouts and pages can both call it. */
export const requireUser = cache(async () => {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  return session.user;
});
