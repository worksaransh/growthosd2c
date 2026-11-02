// Everything that changes or lists accounts. Each function re-checks who is asking against the rules
// (the screens hide buttons, but this is what actually stops a request), does the work in one
// transaction, and records it in the audit log. Passwords are only ever hashed here; the one-time
// passwords handed back are never stored or logged.
import bcrypt from "bcryptjs";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { actorOf, type CurrentUser } from "./current-user";
import { AccessError } from "./errors";
import { lockAccessChanges } from "./lock";
import { generatePassword } from "./password-generator";
import { validateNewPassword } from "./password-policy";
import {
  canActOn,
  canChangeRoles,
  canDisable,
  canGrantOwner,
  canManageAccounts,
  checkAccessRemains,
  normalizeEmail,
  validateDisplayName,
  validateEmail,
  validateRoleSelection,
  type AccountState,
  type Check,
} from "./rules";
import type { CustomRole } from "./permissions";
import type { CreatedAccount, UserRow } from "./types";

type Db = PrismaClient | Prisma.TransactionClient;

const BCRYPT_COST = 12;

function assertOk(check: Check): void {
  if (!check.ok) throw new AccessError(403, check.reason);
}

const rolesOf = (account: { roles: { role: { name: string } }[] }) => account.roles.map(({ role }) => role.name).sort();

/** Who has an account and which roles are in play, for the "would this lock everyone out" check. */
async function loadRoster(client: Db, businessId: string): Promise<{ accounts: AccountState[]; customRoles: CustomRole[]; roleNames: string[] }> {
  const [users, roles] = await Promise.all([
    client.user.findMany({ where: { businessId }, select: { id: true, isActive: true, roles: { select: { role: { select: { name: true } } } } } }),
    client.role.findMany({ select: { name: true, permissions: true } }),
  ]);
  return {
    accounts: users.map((user) => ({ id: user.id, isActive: user.isActive, roles: rolesOf(user) })),
    customRoles: roles,
    roleNames: roles.map((role) => role.name),
  };
}

async function loadTarget(client: Db, actor: CurrentUser, userId: string) {
  const target = await client.user.findFirst({
    where: { id: userId, businessId: actor.businessId },
    select: { id: true, email: true, isActive: true, mustChangePassword: true, roles: { select: { role: { select: { name: true } } } } },
  });
  if (!target) throw new AccessError(404, "That account doesn't exist.");
  return { id: target.id, email: target.email, isActive: target.isActive, mustChangePassword: target.mustChangePassword, roles: rolesOf(target) };
}

async function roleIds(client: Db, names: readonly string[]): Promise<string[]> {
  const found = await client.role.findMany({ where: { name: { in: [...names] } }, select: { id: true, name: true } });
  return names.map((name) => found.find((role) => role.name === name)!.id);
}

// ── Reading ────────────────────────────────────────────────────────────────────────────────────

export async function listAccounts(businessId: string): Promise<UserRow[]> {
  const users = await db.user.findMany({
    where: { businessId },
    orderBy: [{ isActive: "desc" }, { createdAt: "asc" }],
    select: {
      id: true,
      email: true,
      name: true,
      isActive: true,
      mustChangePassword: true,
      lastLoginAt: true,
      createdAt: true,
      roles: { select: { role: { select: { name: true } } } },
    },
  });
  return users.map((user) => ({
    id: user.id,
    email: user.email,
    name: user.name,
    isActive: user.isActive,
    mustChangePassword: user.mustChangePassword,
    lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
    createdAt: user.createdAt.toISOString(),
    roles: rolesOf(user),
  }));
}

// ── Changing ───────────────────────────────────────────────────────────────────────────────────

/** Creates an account with a generated temporary password, which is returned once and never stored. */
export async function createAccount(actor: CurrentUser, input: { email: string; name: string; roles: string[] }): Promise<CreatedAccount> {
  assertOk(canManageAccounts(actorOf(actor)));

  const email = normalizeEmail(input.email);
  const name = input.name.trim();
  const problem = validateEmail(email) ?? validateDisplayName(name);
  if (problem) throw new AccessError(400, problem);

  const temporaryPassword = generatePassword();
  const passwordHash = await bcrypt.hash(temporaryPassword, BCRYPT_COST);
  try {
    const created = await db.$transaction(async (tx) => {
      await lockAccessChanges(tx, actor.businessId);
      const roster = await loadRoster(tx, actor.businessId);
      const roleProblem = validateRoleSelection(input.roles, roster.roleNames);
      if (roleProblem) throw new AccessError(400, roleProblem);
      assertOk(canChangeRoles(actorOf(actor), [], input.roles));
      if (await tx.user.findUnique({ where: { email }, select: { id: true } })) {
        throw new AccessError(409, "An account with that email already exists.");
      }

      const user = await tx.user.create({
        data: {
          email,
          name: name || null,
          businessId: actor.businessId,
          passwordHash,
          mustChangePassword: true,
          roles: { create: (await roleIds(tx, input.roles)).map((roleId) => ({ roleId })) },
        },
        select: { id: true },
      });
      await recordAudit(tx, { userId: actor.id, action: "user.created", entity: "user", entityId: user.id, after: { email, roles: input.roles } });
      return user;
    });
    return { id: created.id, email, temporaryPassword };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AccessError(409, "An account with that email already exists.");
    }
    throw error;
  }
}

export async function changeRoles(actor: CurrentUser, userId: string, roles: string[]): Promise<void> {
  await db.$transaction(async (tx) => {
    await lockAccessChanges(tx, actor.businessId);
    const target = await loadTarget(tx, actor, userId);
    assertOk(canActOn(actorOf(actor), target));

    const roster = await loadRoster(tx, actor.businessId);
    const roleProblem = validateRoleSelection(roles, roster.roleNames);
    if (roleProblem) throw new AccessError(400, roleProblem);
    assertOk(canChangeRoles(actorOf(actor), target.roles, roles));
    assertOk(canGrantOwner(target.roles, roles, target));
    assertOk(checkAccessRemains(roster.accounts, roster.customRoles, { kind: "account", id: target.id, roles }));

    const next = [...roles].sort();
    if (next.join("\u0000") === target.roles.join("\u0000")) return;

    await tx.userRole.deleteMany({ where: { userId } });
    await tx.userRole.createMany({ data: (await roleIds(tx, roles)).map((roleId) => ({ userId, roleId })) });
    await recordAudit(tx, {
      userId: actor.id,
      action: "user.roles_changed",
      entity: "user",
      entityId: userId,
      before: { email: target.email, roles: target.roles },
      after: { email: target.email, roles: next },
    });
  });
}

/**
 * Turning an account off also ends every session it has: a cookie only stops working while the account is
 * off, so without the version bump, turning it back on would revive a stolen laptop's sign-in.
 */
export async function setActive(actor: CurrentUser, userId: string, active: boolean): Promise<void> {
  await db.$transaction(async (tx) => {
    await lockAccessChanges(tx, actor.businessId);
    const target = await loadTarget(tx, actor, userId);
    assertOk(canActOn(actorOf(actor), target));
    if (target.isActive === active) return;

    if (!active) {
      assertOk(canDisable(actor, target));
      const roster = await loadRoster(tx, actor.businessId);
      assertOk(checkAccessRemains(roster.accounts, roster.customRoles, { kind: "account", id: target.id, isActive: false }));
    }

    await tx.user.update({ where: { id: userId }, data: active ? { isActive: true } : { isActive: false, sessionVersion: { increment: 1 } } });
    await recordAudit(tx, {
      userId: actor.id,
      action: active ? "user.activated" : "user.deactivated",
      entity: "user",
      entityId: userId,
      after: { email: target.email },
    });
  });
}

/** Gives someone else a new temporary password, signs them out everywhere, and returns it once. */
export async function resetPassword(actor: CurrentUser, userId: string): Promise<{ temporaryPassword: string }> {
  if (actor.id === userId) throw new AccessError(400, "Use “Change password” in the account menu to change your own password.");

  const temporaryPassword = generatePassword();
  const passwordHash = await bcrypt.hash(temporaryPassword, BCRYPT_COST);
  await db.$transaction(async (tx) => {
    await lockAccessChanges(tx, actor.businessId);
    const target = await loadTarget(tx, actor, userId);
    assertOk(canActOn(actorOf(actor), target));
    await tx.user.update({ where: { id: userId }, data: { passwordHash, mustChangePassword: true, sessionVersion: { increment: 1 } } });
    await recordAudit(tx, { userId: actor.id, action: "user.password_reset", entity: "user", entityId: userId, after: { email: target.email } });
  });
  return { temporaryPassword };
}

/** The signed-in person changing their own password. Ends every session signed in before it, including this one. */
export async function changeOwnPassword(userId: string, current: string, next: string): Promise<void> {
  const account = await db.user.findUnique({ where: { id: userId }, select: { id: true, email: true, passwordHash: true } });
  if (!account) throw new AccessError(404, "That account doesn't exist.");

  if (!(await bcrypt.compare(current, account.passwordHash))) throw new AccessError(400, "Your current password isn't right.");
  const problem = validateNewPassword(next, { email: account.email, current });
  if (problem) throw new AccessError(400, problem);

  const passwordHash = await bcrypt.hash(next, BCRYPT_COST);
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { passwordHash, mustChangePassword: false, sessionVersion: { increment: 1 } } });
    await recordAudit(tx, { userId, action: "user.password_changed", entity: "user", entityId: userId, after: { email: account.email } });
  });
}
