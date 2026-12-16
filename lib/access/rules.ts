// The rules for who may change whose account, and what must never be lost. Pure, so they are tested
// without a database; the server layer loads the facts, asks these, and acts only on "ok".
import {
  isBuiltInRoleName,
  isOwner,
  resolvePermissions,
  type CustomRole,
  type PermissionKey,
} from "./permissions";

export type Check = { ok: true } | { ok: false; reason: string };

const OK: Check = { ok: true };
const refuse = (reason: string): Check => ({ ok: false, reason });

export type Actor = {
  id: string;
  roles: readonly string[];
  permissions: ReadonlySet<PermissionKey>;
};

export function canManageAccounts(actor: Actor): Check {
  return actor.permissions.has("admin.users") ? OK : refuse("Your role can't manage accounts.");
}

/** Anyone who manages accounts may act on them, except that only an Owner may touch an Owner's. */
export function canActOn(actor: Actor, target: { roles: readonly string[] }): Check {
  const manage = canManageAccounts(actor);
  if (!manage.ok) return manage;
  if (isOwner(target.roles) && !isOwner(actor.roles)) return refuse("Only an Owner can change an Owner's account.");
  return OK;
}

/** Giving or removing the Owner role is for Owners only. */
export function canChangeRoles(actor: Actor, current: readonly string[], next: readonly string[]): Check {
  const manage = canManageAccounts(actor);
  if (!manage.ok) return manage;
  if (isOwner(current) !== isOwner(next) && !isOwner(actor.roles)) {
    return refuse("Only an Owner can give or remove the Owner role.");
  }
  return OK;
}

/**
 * Owner can do anything, so it isn't handed to an account still on its temporary password: whoever set the
 * account up (an Admin, say) knows that password and could sign in as the new Owner before its holder does.
 */
export function canGrantOwner(current: readonly string[], next: readonly string[], target: { mustChangePassword: boolean }): Check {
  if (isOwner(current) || !isOwner(next) || !target.mustChangePassword) return OK;
  return refuse("This account is still on its temporary password, which whoever set it up knows. Give Owner once its holder has signed in and chosen their own.");
}

/** What the person asking may do, and what the person acted on is, in one brand the person acted on belongs to. */
export type BrandStanding = { businessId: string; actorCanManage: boolean; actorIsOwner: boolean; targetIsOwner: boolean };

/**
 * A person's password, authenticator and sign-in pause are one for every brand they belong to, so changing them for someone else changes
 * how they get into brands the person asking may have nothing to do with: an Admin of one brand must not be able to take over an Owner's
 * account in another. It is allowed only when the person asking could do it in each of the other brands too (manage accounts there, and
 * be an Owner wherever the person is one). A person in one brand only has no other brands, so nothing changes for them.
 */
export function canManageSignIn(otherBrands: readonly BrandStanding[]): Check {
  const blocked = otherBrands.some((brand) => !brand.actorCanManage || (brand.targetIsOwner && !brand.actorIsOwner));
  return blocked
    ? refuse("This person also belongs to other brands you don't manage, so only they can change this, from their own account menu. An Owner of each of those brands can do it for them.")
    : OK;
}

/** You can't turn off the account you are using. */
export function canDisable(actor: Pick<Actor, "id">, target: { id: string }): Check {
  return actor.id === target.id ? refuse("You can't disable your own account.") : OK;
}

// ── Never lock everyone out ────────────────────────────────────────────────────────────────────

export type AccountState = { id: string; isActive: boolean; roles: readonly string[] };

export type AccessChange =
  | { kind: "account"; id: string; roles?: readonly string[]; isActive?: boolean }
  /** `permissions: null` removes the custom role. */
  | { kind: "role"; name: string; permissions: readonly string[] | null };

type Standing = { owner: boolean; admin: boolean };

function standing(accounts: readonly AccountState[], customRoles: readonly CustomRole[]): Standing {
  const active = accounts.filter((account) => account.isActive);
  return {
    owner: active.some((account) => isOwner(account.roles)),
    admin: active.some((account) => resolvePermissions(account.roles, customRoles).has("admin.users")),
  };
}

/**
 * Refuses a change that would leave the business without an active Owner, or with nobody who can
 * manage accounts. It only objects to making things worse: if the business is already in that state,
 * unrelated changes still go through.
 */
export function checkAccessRemains(
  accounts: readonly AccountState[],
  customRoles: readonly CustomRole[],
  change: AccessChange,
): Check {
  let nextAccounts = accounts;
  let nextRoles = customRoles;

  if (change.kind === "account") {
    nextAccounts = accounts.map((account) =>
      account.id === change.id
        ? { ...account, roles: change.roles ?? account.roles, isActive: change.isActive ?? account.isActive }
        : account,
    );
  } else if (change.permissions === null) {
    nextRoles = customRoles.filter((role) => role.name !== change.name);
  } else {
    const permissions = change.permissions;
    nextRoles = customRoles.map((role) => (role.name === change.name ? { ...role, permissions } : role));
  }

  const before = standing(accounts, customRoles);
  const after = standing(nextAccounts, nextRoles);
  if (before.owner && !after.owner) return refuse("There must always be at least one active Owner.");
  if (before.admin && !after.admin) return refuse("At least one active account must be able to manage accounts and roles.");
  return OK;
}

// ── Input checks ───────────────────────────────────────────────────────────────────────────────

export const MAX_EMAIL_LENGTH = 254;
export const MAX_NAME_LENGTH = 80;
export const MIN_ROLE_NAME_LENGTH = 2;
export const MAX_ROLE_NAME_LENGTH = 40;
export const MAX_ROLE_DESCRIPTION_LENGTH = 200;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ROLE_NAME_PATTERN = /^[\p{L}\p{N}][\p{L}\p{N} &.'-]*$/u;

/** Emails are compared and stored lower-cased and trimmed. */
export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

/** An error message for a (normalized) email, or null when it is fine. */
export function validateEmail(email: string): string | null {
  if (email.length === 0) return "Enter an email address.";
  if (email.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(email)) return "That doesn't look like an email address.";
  return null;
}

/** The display name is optional. */
export function validateDisplayName(name: string): string | null {
  return name.trim().length > MAX_NAME_LENGTH ? `Keep the name under ${MAX_NAME_LENGTH} characters.` : null;
}

export function validateRoleName(rawName: string): string | null {
  const name = rawName.trim();
  if (name.length < MIN_ROLE_NAME_LENGTH || name.length > MAX_ROLE_NAME_LENGTH) {
    return `Role names are ${MIN_ROLE_NAME_LENGTH} to ${MAX_ROLE_NAME_LENGTH} characters.`;
  }
  if (!ROLE_NAME_PATTERN.test(name)) return "Use letters, numbers, spaces, and & . ' - only.";
  if (isBuiltInRoleName(name)) return "That name belongs to a built-in role. Pick another.";
  return null;
}

export function validateRoleDescription(description: string): string | null {
  return description.trim().length > MAX_ROLE_DESCRIPTION_LENGTH
    ? `Keep the description under ${MAX_ROLE_DESCRIPTION_LENGTH} characters.`
    : null;
}

/** An account needs at least one role, each one real, none repeated. */
export function validateRoleSelection(selected: readonly string[], existingNames: readonly string[]): string | null {
  if (selected.length === 0) return "Choose at least one role.";
  if (new Set(selected).size !== selected.length) return "Each role can only be chosen once.";
  const known = new Set(existingNames);
  const missing = selected.find((name) => !known.has(name));
  return missing === undefined ? null : `There is no role called "${missing}".`;
}
