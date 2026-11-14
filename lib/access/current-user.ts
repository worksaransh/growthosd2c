import { db } from "@/lib/db";
import { pickActiveBrand, type BrandRef } from "./brand";
import { resolvePermissions, type PermissionKey } from "./permissions";
import { sessionExpired } from "./session-policy";
import type { Actor } from "./rules";

/** The signed-in person, as the database says they are right now. Plain data, safe to hand to the browser. */
export type CurrentUser = {
  id: string;
  /** The brand this request is for: every screen, download and action reads this brand and no other. */
  businessId: string;
  /** Every brand the person may open (the one above is among them), in the order they joined. */
  brands: BrandRef[];
  email: string;
  name: string | null;
  /** Their roles in THIS brand. */
  roles: string[];
  permissions: PermissionKey[];
  /** Still on a temporary password: the app sends them to choose their own before anything else. */
  mustChangePassword: boolean;
  /** Signs in with a code from an authenticator app as well as the password. */
  twoStepEnabled: boolean;
  /** An Owner of any brand they belong to requires two-step sign-in and this account hasn't set it up: the app sends them to do that next. */
  mustSetUpTwoStep: boolean;
};

export type SessionCheck =
  | { status: "signed_out" }
  /** The cookie is valid but the account isn't any more: disabled, or the password changed since sign-in. */
  | { status: "ended"; reason: "disabled" | "changed" | "expired" }
  | { status: "ok"; user: CurrentUser };

type SessionLike = { user?: { id?: string; sv?: number; signedAt?: number } } | null;

/**
 * Turns the session cookie into a person, by looking them up. The cookie only proves who signed in;
 * whether the account is still active, which brands it belongs to and what its roles in the chosen one allow are read fresh, so
 * disabling an account or changing a role takes effect on the very next request rather than when the cookie expires.
 * `preferredBrand` is the brand the person last picked: used only if they still belong to it (see brand.ts).
 */
export async function checkSession(session: SessionLike, preferredBrand: string | null = null): Promise<SessionCheck> {
  const id = session?.user?.id;
  if (!id) return { status: "signed_out" };
  // A sign-in lasts at most 30 days, however often the app was opened in between.
  if (sessionExpired(session?.user?.signedAt)) return { status: "ended", reason: "expired" };

  const account = await db.user.findUnique({
    where: { id },
    select: {
      id: true,
      businessId: true,
      email: true,
      name: true,
      isActive: true,
      mustChangePassword: true,
      sessionVersion: true,
      twoStepEnabledAt: true,
      memberships: { where: { isActive: true }, orderBy: { createdAt: "asc" }, select: { business: { select: { id: true, name: true, twoStepRequired: true } } } },
      roles: { select: { businessId: true, role: { select: { name: true, permissions: true } } } },
    },
  });
  if (!account || !account.isActive) return { status: "ended", reason: "disabled" };
  // Sessions from before this was tracked carry no version, which counts as 0.
  if ((session?.user?.sv ?? 0) !== account.sessionVersion) return { status: "ended", reason: "changed" };

  const brands = account.memberships.map(({ business }) => ({ id: business.id, name: business.name }));
  const active = pickActiveBrand(brands, preferredBrand, account.businessId);
  // An account that belongs, and is switched on, in no brand has nothing to open.
  if (!active) return { status: "ended", reason: "disabled" };

  // Only the roles held in the brand being used count: being Owner of one brand gives nothing in another.
  const held = account.roles.filter((entry) => entry.businessId === active.id);
  const roles = held.map(({ role }) => role.name);
  const permissions = [...resolvePermissions(roles, held.map(({ role }) => role))];
  return {
    status: "ok",
    user: {
      id: account.id,
      businessId: active.id,
      brands,
      email: account.email,
      name: account.name,
      roles,
      permissions,
      mustChangePassword: account.mustChangePassword,
      twoStepEnabled: account.twoStepEnabledAt !== null,
      // One brand requiring it is enough: the sign-in is one, whichever brand is open.
      mustSetUpTwoStep: account.twoStepEnabledAt === null && account.memberships.some(({ business }) => business.twoStepRequired),
    },
  };
}

export function can(user: Pick<CurrentUser, "permissions">, permission: PermissionKey): boolean {
  return user.permissions.includes(permission);
}

export function permissionSet(user: Pick<CurrentUser, "permissions">): Set<PermissionKey> {
  return new Set(user.permissions);
}

/** The shape the account rules work with. */
export function actorOf(user: CurrentUser): Actor {
  return { id: user.id, roles: user.roles, permissions: permissionSet(user) };
}
