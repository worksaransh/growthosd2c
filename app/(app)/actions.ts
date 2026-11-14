"use server";

import { revalidatePath } from "next/cache";
import { signOut } from "@/auth";
import { rememberBrand } from "@/lib/access/brand-cookie";
import { requireAccount } from "@/lib/session";

export async function signOutAction() {
  await signOut({ redirectTo: "/login" });
}

/**
 * Remembers which brand the person picked, so every screen after this one is that brand's. Only a brand they belong to (and are switched on in)
 * is accepted, checked against the database here; anything else is ignored. The cookie is also checked again on every request.
 */
export async function switchBrandAction(businessId: unknown): Promise<{ ok: boolean }> {
  const user = await requireAccount();
  if (typeof businessId !== "string" || !user.brands.some((brand) => brand.id === businessId)) return { ok: false };
  await rememberBrand(businessId);
  revalidatePath("/", "layout");
  return { ok: true };
}
