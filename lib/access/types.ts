// The shapes the admin screens exchange with the server. Plain data only: no password hashes, ever.
import type { PermissionKey } from "./permissions";

export type UserRow = {
  id: string;
  email: string;
  name: string | null;
  isActive: boolean;
  /** Still on the temporary password an admin handed over. */
  mustChangePassword: boolean;
  /** Signs in with a code from an authenticator app as well as the password. */
  twoStepEnabled: boolean;
  /** Paused after too many wrong sign-in attempts. */
  locked: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  /** Their roles in THIS brand. */
  roles: string[];
  /** How many other brands they are switched on in (their password and authenticator are shared with all of them). */
  otherBrands: number;
};

export type RoleRow = {
  id: string;
  name: string;
  description: string;
  builtIn: boolean;
  permissions: PermissionKey[];
  /** How many accounts carry the role. */
  users: number;
};

/** A new account's id and its temporary password, which is handed over once and never stored. */
export type CreatedAccount = { id: string; email: string; temporaryPassword: string };

/** What happened to one person when a whole team was added at once, listed in the order they were sent. */
export type TeamResult = { ok: true; account: CreatedAccount } | { ok: false; error: string };

export type ActivityRow = {
  id: string;
  at: string;
  /** Who did it: an email, or "System" when no one is recorded. */
  who: string;
  text: string;
};

/** What an admin action returns to the screen. Errors are messages meant to be shown, not stack traces. */
export type ActionResult<T = null> = { ok: true; data: T } | { ok: false; error: string };
