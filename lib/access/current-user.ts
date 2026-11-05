import { db } from "@/lib/db";
import { resolvePermissions, type PermissionKey } from "./permissions";
import type { Actor } from "./rules";

/** The signed-in person, as the database says they are right now. Plain data, safe to hand to the browser. */
export type CurrentUser = {
  id: string;
  businessId: string;
  email: string;
  name: string | null;
  roles: string[];
  permissions: PermissionKey[];
  /** Still on a temporary password: the app sends them to choose their own before anything else. */
  mustChangePassword: boolean;
  /** Signs in with a code from an authenticator app as well as the password. */
  twoStepEnabled: boolean;
  /** An Owner requires two-step sign-in and this account hasn't set it up: the app sends them to do that next. */
  mustSetUpTwoStep: boolean;
};

export type SessionCheck =
  | { status: "signed_out" }
  /** The cookie is valid but the account isn't any more: disabled, or the password changed since sign-in. */
  | { status: "ended"; reason: "disabled" | "changed" }
  | { status: "ok"; user: CurrentUser };

type SessionLike = { user?: { id?: string; sv?: number } } | null;

/**
 * Turns the session cookie into a person, by looking them up. The cookie only proves who signed in;
 * whether the account is still active and what its roles allow are read fresh, so disabling an account
 * or changing a role takes effect on the very next request rather than when the cookie expires.
 */
export async function checkSession(session: SessionLike): Promise<SessionCheck> {
  const id = session?.user?.id;
  if (!id) return { status: "signed_out" };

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
      business: { select: { twoStepRequired: true } },
      roles: { select: { role: { select: { name: true, permissions: true } } } },
    },
  });
  if (!account || !account.isActive) return { status: "ended", reason: "disabled" };
  // Sessions from before this was tracked carry no version, which counts as 0.
  if ((session?.user?.sv ?? 0) !== account.sessionVersion) return { status: "ended", reason: "changed" };

  const roles = account.roles.map(({ role }) => role.name);
  const permissions = [...resolvePermissions(roles, account.roles.map(({ role }) => role))];
  return {
    status: "ok",
    user: {
      id: account.id,
      businessId: account.businessId,
      email: account.email,
      name: account.name,
      roles,
      permissions,
      mustChangePassword: account.mustChangePassword,
      twoStepEnabled: account.twoStepEnabledAt !== null,
      mustSetUpTwoStep: account.business.twoStepRequired && account.twoStepEnabledAt === null,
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
