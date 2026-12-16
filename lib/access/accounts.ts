// Everything that changes or lists accounts. Each function re-checks who is asking against the rules
// (the screens hide buttons, but this is what actually stops a request), does the work in one
// transaction, and records it in the audit log. Passwords are only ever hashed here; the one-time
// passwords handed back are never stored or logged.
import bcrypt from "bcryptjs";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { recordAccountAudit, recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { rolesOfBrand } from "./brand";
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
  canManageSignIn,
  checkAccessRemains,
  normalizeEmail,
  validateDisplayName,
  validateEmail,
  validateRoleSelection,
  type AccountState,
  type Check,
} from "./rules";
import { isOwner, resolvePermissions, type CustomRole } from "./permissions";
import type { CreatedAccount, UserRow } from "./types";

type Db = PrismaClient | Prisma.TransactionClient;

const BCRYPT_COST = 12;

function assertOk(check: Check): void {
  if (!check.ok) throw new AccessError(403, check.reason);
}

const rolesOf = (account: { roles: { role: { name: string } }[] }) => account.roles.map(({ role }) => role.name).sort();

/** Who belongs to a brand and which roles are in play there, for the "would this lock everyone out" check. */
export async function loadRoster(client: Db, businessId: string): Promise<{ accounts: AccountState[]; customRoles: CustomRole[]; roleNames: string[] }> {
  const [members, roles] = await Promise.all([
    client.membership.findMany({
      where: { businessId },
      select: { isActive: true, user: { select: { id: true, isActive: true, roles: { where: { businessId }, select: { role: { select: { name: true } } } } } } },
    }),
    client.role.findMany({ where: rolesOfBrand(businessId), select: { name: true, permissions: true } }),
  ]);
  return {
    accounts: members.map((member) => ({ id: member.user.id, isActive: member.isActive && member.user.isActive, roles: rolesOf(member.user) })),
    customRoles: roles,
    roleNames: roles.map((role) => role.name),
  };
}

/** A member of the acting person's brand (anyone else, in another brand, doesn't exist as far as this brand is concerned). */
async function loadTarget(client: Db, actor: CurrentUser, userId: string) {
  const member = await client.membership.findUnique({
    where: { userId_businessId: { userId, businessId: actor.businessId } },
    select: {
      isActive: true,
      user: { select: { id: true, email: true, isActive: true, mustChangePassword: true, roles: { where: { businessId: actor.businessId }, select: { role: { select: { name: true } } } } } },
    },
  });
  if (!member) throw new AccessError(404, "That account doesn't exist.");
  const { user } = member;
  return { id: user.id, email: user.email, isActive: member.isActive && user.isActive, mustChangePassword: user.mustChangePassword, roles: rolesOf(user) };
}

async function roleIds(client: Db, businessId: string, names: readonly string[]): Promise<string[]> {
  const found = await client.role.findMany({ where: { name: { in: [...names] }, ...rolesOfBrand(businessId) }, select: { id: true, name: true } });
  return names.map((name) => found.find((role) => role.name === name)!.id);
}

/**
 * A person's password, authenticator and pause are one for all their brands, so before changing them for someone who belongs to more than
 * one, the person asking has to be able to do it in each of the others too (see canManageSignIn).
 */
async function assertCanManageSignIn(client: Db, actor: CurrentUser, userId: string): Promise<void> {
  const others = await client.membership.findMany({ where: { userId, isActive: true, businessId: { not: actor.businessId } }, select: { businessId: true } });
  if (others.length === 0) return;
  const ids = others.map((member) => member.businessId);
  const [targetRoles, actorMemberships, actorRoles] = await Promise.all([
    client.userRole.findMany({ where: { userId, businessId: { in: ids } }, select: { businessId: true, role: { select: { name: true } } } }),
    client.membership.findMany({ where: { userId: actor.id, isActive: true, businessId: { in: ids } }, select: { businessId: true } }),
    client.userRole.findMany({ where: { userId: actor.id, businessId: { in: ids } }, select: { businessId: true, role: { select: { name: true, permissions: true } } } }),
  ]);
  const standings = ids.map((businessId) => {
    const member = actorMemberships.some((entry) => entry.businessId === businessId);
    const mine = actorRoles.filter((entry) => entry.businessId === businessId).map((entry) => entry.role);
    const names = mine.map((role) => role.name);
    return {
      businessId,
      actorCanManage: member && resolvePermissions(names, mine).has("admin.users"),
      actorIsOwner: member && isOwner(names),
      targetIsOwner: isOwner(targetRoles.filter((entry) => entry.businessId === businessId).map((entry) => entry.role.name)),
    };
  });
  assertOk(canManageSignIn(standings));
}

// ── Reading ────────────────────────────────────────────────────────────────────────────────────

export async function listAccounts(businessId: string): Promise<UserRow[]> {
  const members = await db.membership.findMany({
    where: { businessId },
    orderBy: [{ isActive: "desc" }, { createdAt: "asc" }],
    select: {
      isActive: true,
      createdAt: true,
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          isActive: true,
          mustChangePassword: true,
          lastLoginAt: true,
          twoStepEnabledAt: true,
          lockedUntil: true,
          roles: { where: { businessId }, select: { role: { select: { name: true } } } },
          _count: { select: { memberships: { where: { isActive: true, businessId: { not: businessId } } } } },
        },
      },
    },
  });
  const now = new Date();
  return members.map(({ user, isActive, createdAt }) => ({
    id: user.id,
    email: user.email,
    name: user.name,
    isActive: isActive && user.isActive,
    mustChangePassword: user.mustChangePassword,
    twoStepEnabled: user.twoStepEnabledAt !== null,
    locked: user.lockedUntil !== null && user.lockedUntil > now,
    lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
    createdAt: createdAt.toISOString(),
    roles: rolesOf(user),
    otherBrands: user._count.memberships,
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
        throw new AccessError(409, EXISTING_ACCOUNT);
      }

      const user = await tx.user.create({
        data: {
          email,
          name: name || null,
          businessId: actor.businessId,
          passwordHash,
          mustChangePassword: true,
          memberships: { create: { businessId: actor.businessId } },
          roles: { create: (await roleIds(tx, actor.businessId, input.roles)).map((roleId) => ({ roleId, businessId: actor.businessId })) },
        },
        select: { id: true },
      });
      await recordAudit(tx, { userId: actor.id, businessId: actor.businessId, action: "user.created", entity: "user", entityId: user.id, after: { email, roles: input.roles } });
      return user;
    });
    return { id: created.id, email, temporaryPassword };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AccessError(409, EXISTING_ACCOUNT);
    }
    throw error;
  }
}

const EXISTING_ACCOUNT = "An account with that email already exists. If it is someone from another of your brands, use “Add an existing person” to give them access to this one.";

/**
 * Gives a person who already has an account (made for another brand) access to this one, with roles chosen here. Their password, authenticator
 * and everything in their other brands are untouched; nothing is sent to them and there is no temporary password.
 */
export async function addExistingMember(actor: CurrentUser, input: { email: string; roles: string[] }): Promise<{ id: string; email: string }> {
  assertOk(canManageAccounts(actorOf(actor)));
  const email = normalizeEmail(input.email);
  const problem = validateEmail(email);
  if (problem) throw new AccessError(400, problem);

  return db.$transaction(async (tx) => {
    await lockAccessChanges(tx, actor.businessId);
    const roster = await loadRoster(tx, actor.businessId);
    const roleProblem = validateRoleSelection(input.roles, roster.roleNames);
    if (roleProblem) throw new AccessError(400, roleProblem);
    assertOk(canChangeRoles(actorOf(actor), [], input.roles));

    const user = await tx.user.findUnique({ where: { email }, select: { id: true, email: true, mustChangePassword: true } });
    if (!user) throw new AccessError(404, "There is no account with that email. Use “Add person” to make one.");
    const existing = await tx.membership.findUnique({ where: { userId_businessId: { userId: user.id, businessId: actor.businessId } }, select: { isActive: true } });
    if (existing) {
      throw new AccessError(409, existing.isActive ? "That person already has access to this brand." : "That person belongs to this brand but is switched off. Turn them on in the list.");
    }
    assertOk(canGrantOwner([], input.roles, user));

    await tx.membership.create({ data: { userId: user.id, businessId: actor.businessId } });
    await tx.userRole.createMany({ data: (await roleIds(tx, actor.businessId, input.roles)).map((roleId) => ({ userId: user.id, businessId: actor.businessId, roleId })) });
    // An account that was switched off everywhere comes back on when a brand takes it in.
    await tx.user.update({ where: { id: user.id }, data: { isActive: true } });
    await recordAudit(tx, { userId: actor.id, businessId: actor.businessId, action: "user.added_to_brand", entity: "user", entityId: user.id, after: { email: user.email, roles: input.roles } });
    return { id: user.id, email: user.email };
  });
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

    // Only the roles held in this brand: the same person's roles in other brands are theirs to those brands.
    await tx.userRole.deleteMany({ where: { userId, businessId: actor.businessId } });
    await tx.userRole.createMany({ data: (await roleIds(tx, actor.businessId, roles)).map((roleId) => ({ userId, businessId: actor.businessId, roleId })) });
    await recordAudit(tx, {
      userId: actor.id,
      businessId: actor.businessId,
      action: "user.roles_changed",
      entity: "user",
      entityId: userId,
      before: { email: target.email, roles: target.roles },
      after: { email: target.email, roles: next },
    });
  });
}

/**
 * Turns a person off (or on) IN THIS BRAND: their other brands are not touched, and the account itself is off only when it is off in
 * all of them. Turning someone off also ends every session they have: a cookie only stops working while the person is off, so without
 * the version bump, turning them back on would revive a stolen laptop's sign-in.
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

    await tx.membership.update({ where: { userId_businessId: { userId, businessId: actor.businessId } }, data: { isActive: active } });
    const stillOn = (await tx.membership.count({ where: { userId, isActive: true } })) > 0;
    await tx.user.update({ where: { id: userId }, data: active ? { isActive: true } : { isActive: stillOn, sessionVersion: { increment: 1 } } });
    await recordAudit(tx, {
      userId: actor.id,
      businessId: actor.businessId,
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
    await assertCanManageSignIn(tx, actor, userId);
    await tx.user.update({
      where: { id: userId },
      data: { passwordHash, mustChangePassword: true, sessionVersion: { increment: 1 }, failedSignIns: 0, lockedUntil: null },
    });
    await recordAudit(tx, { userId: actor.id, businessId: actor.businessId, action: "user.password_reset", entity: "user", entityId: userId, after: { email: target.email } });
  });
  return { temporaryPassword };
}

/**
 * For someone who lost their phone: turns their two-step sign-in off so they can set it up again, and ends their sessions
 * (a lost phone may be in someone else's hands). Their recovery codes go with it.
 */
export async function resetTwoStep(actor: CurrentUser, userId: string): Promise<void> {
  if (actor.id === userId) throw new AccessError(400, "Use “Two-step sign-in” in the account menu to change your own.");

  await db.$transaction(async (tx) => {
    await lockAccessChanges(tx, actor.businessId);
    const target = await loadTarget(tx, actor, userId);
    assertOk(canActOn(actorOf(actor), target));
    await assertCanManageSignIn(tx, actor, userId);
    await tx.user.update({
      where: { id: userId },
      data: { twoStepSecret: null, twoStepEnabledAt: null, twoStepLastStep: null, failedSignIns: 0, lockedUntil: null, sessionVersion: { increment: 1 } },
    });
    await tx.recoveryCode.deleteMany({ where: { userId } });
    await recordAudit(tx, { userId: actor.id, businessId: actor.businessId, action: "user.two_step_reset", entity: "user", entityId: userId, after: { email: target.email } });
  });
}

/** Lifts the pause that too many wrong sign-in attempts put on an account. */
export async function unlockAccount(actor: CurrentUser, userId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    const target = await loadTarget(tx, actor, userId);
    assertOk(canActOn(actorOf(actor), target));
    await assertCanManageSignIn(tx, actor, userId);
    await tx.user.update({ where: { id: userId }, data: { failedSignIns: 0, lockedUntil: null } });
    await recordAudit(tx, { userId: actor.id, businessId: actor.businessId, action: "user.unlocked", entity: "user", entityId: userId, after: { email: target.email } });
  });
}

/** Whether everyone has to set up two-step sign-in. Owners only: it decides how every account signs in. */
export async function setTwoStepRequired(actor: CurrentUser, required: boolean): Promise<void> {
  if (!isOwner(actor.roles)) throw new AccessError(403, "Only an Owner can change this.");
  await db.$transaction(async (tx) => {
    const business = await tx.business.findUniqueOrThrow({ where: { id: actor.businessId }, select: { twoStepRequired: true } });
    if (business.twoStepRequired === required) return;
    await tx.business.update({ where: { id: actor.businessId }, data: { twoStepRequired: required } });
    await recordAudit(tx, { userId: actor.id, businessId: actor.businessId, action: "business.two_step_required", entity: "business", entityId: actor.businessId, after: { required } });
  });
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
    await recordAccountAudit(tx, { userId, action: "user.password_changed", entity: "user", entityId: userId, after: { email: account.email } });
  });
}
