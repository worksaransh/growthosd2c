import { cookies } from "next/headers";
import { BRAND_COOKIE } from "./brand";

/** The brand the person last picked (see brand.ts): a preference to be checked against their memberships, never trusted by itself. */
export async function preferredBrand(): Promise<string | null> {
  return (await cookies()).get(BRAND_COOKIE)?.value ?? null;
}

/** Remembers the person's pick for a year. It holds a brand's id and nothing secret. */
export async function rememberBrand(businessId: string): Promise<void> {
  (await cookies()).set(BRAND_COOKIE, businessId, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 365 });
}
