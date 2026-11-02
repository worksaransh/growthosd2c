// Listing roles and managing the custom ones. The built-in roles live in code (see permissions.ts); the
// table only has a row for each so accounts can point at it. Custom roles keep their permissions in the row.
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { actorOf, type CurrentUser } from "./current-user";
import { AccessError } from "./errors";
import { lockAccessChanges } from "./lock";
import { BUILT_IN_ROLES, builtInRole, cleanPermissions, isPermissionKey } from "./permissions";
import { canManageAccounts, checkAccessRemains, validateRoleDescription, validateRoleName, type Check } from "./rules";
import type { RoleRow } from "./types";

type Db = PrismaClient | Prisma.TransactionClient;

function assertOk(check: Check): void {
  if (!check.ok) throw new AccessError(403, check.reason);
}

/** Makes sure each built-in role has its row (a fresh database gets them from the seed). Safe to repeat. */
async function ensureBuiltInRoles(): Promise<void> {
  const existing = await db.role.findMany({ select: { name: true } });
  const have = new Set(existing.map((role) => role.name));
  const missing = BUILT_IN_ROLES.filter((role) => !have.has(role.name));
  if (missing.length > 0) await db.role.createMany({ data: missing.map((role) => ({ name: role.name })), skipDuplicates: true });
}

export async function listRoleRows(): Promise<RoleRow[]> {
  await ensureBuiltInRoles();
  const rows = await db.role.findMany({
    select: { id: true, name: true, description: true, permissions: true, _count: { select: { users: true } } },
  });
  const byName = new Map(rows.map((row) => [row.name, row]));

  const builtIn: RoleRow[] = BUILT_IN_ROLES.map((role) => {
    const row = byName.get(role.name)!;
    return { id: row.id, name: role.name, description: role.description, builtIn: true, permissions: [...role.permissions], users: row._count.users };
  });
  const custom: RoleRow[] = rows
    .filter((row) => !builtInRole(row.name))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description ?? "",
      builtIn: false,
      permissions: cleanPermissions(row.permissions),
      users: row._count.users,
    }));
  return [...builtIn, ...custom];
}

export type RoleInput = { name: string; description: string; permissions: string[] };

function checkInput(input: RoleInput) {
  const name = input.name.trim();
  const description = input.description.trim();
  const problem = validateRoleName(name) ?? validateRoleDescription(description);
  if (problem) throw new AccessError(400, problem);
  if (input.permissions.some((permission) => !isPermissionKey(permission))) throw new AccessError(400, "One of the chosen permissions doesn't exist.");
  const permissions = cleanPermissions(input.permissions);
  if (permissions.length === 0) throw new AccessError(400, "Choose at least one permission for the role.");
  return { name, description, permissions };
}

async function assertNameFree(client: Db, name: string, exceptId?: string): Promise<void> {
  const clash = await client.role.findFirst({ where: { name: { equals: name, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { id: true } });
  if (clash) throw new AccessError(409, "A role with that name already exists.");
}

async function loadCustomRole(client: Db, roleId: string) {
  const role = await client.role.findUnique({ where: { id: roleId }, select: { id: true, name: true, description: true, permissions: true, _count: { select: { users: true } } } });
  if (!role) throw new AccessError(404, "That role doesn't exist.");
  if (builtInRole(role.name)) throw new AccessError(400, "Built-in roles can't be changed. Create a custom role instead.");
  return role;
}

async function loadAccounts(client: Db, actor: CurrentUser) {
  const [users, roles] = await Promise.all([
    client.user.findMany({ where: { businessId: actor.businessId }, select: { id: true, isActive: true, roles: { select: { role: { select: { name: true } } } } } }),
    client.role.findMany({ select: { name: true, permissions: true } }),
  ]);
  return { accounts: users.map((user) => ({ id: user.id, isActive: user.isActive, roles: user.roles.map(({ role }) => role.name) })), customRoles: roles };
}

// Each of these reads and writes inside one transaction that holds the access lock (see lock.ts), so what
// was checked is still true when it is written: no one can be given the role, or lose a permission, in between.

export async function createRole(actor: CurrentUser, input: RoleInput): Promise<{ id: string }> {
  assertOk(canManageAccounts(actorOf(actor)));
  const clean = checkInput(input);

  return db.$transaction(async (tx) => {
    await lockAccessChanges(tx, actor.businessId);
    await assertNameFree(tx, clean.name);
    const role = await tx.role.create({ data: clean, select: { id: true } });
    await recordAudit(tx, { userId: actor.id, action: "role.created", entity: "role", entityId: role.id, after: clean });
    return role;
  });
}

export async function updateRole(actor: CurrentUser, roleId: string, input: RoleInput): Promise<void> {
  assertOk(canManageAccounts(actorOf(actor)));
  const clean = checkInput(input);

  await db.$transaction(async (tx) => {
    await lockAccessChanges(tx, actor.businessId);
    const role = await loadCustomRole(tx, roleId);
    if (clean.name !== role.name) await assertNameFree(tx, clean.name, role.id);

    const roster = await loadAccounts(tx, actor);
    assertOk(checkAccessRemains(roster.accounts, roster.customRoles, { kind: "role", name: role.name, permissions: clean.permissions }));

    await tx.role.update({ where: { id: roleId }, data: clean });
    await recordAudit(tx, {
      userId: actor.id,
      action: "role.updated",
      entity: "role",
      entityId: roleId,
      before: { name: role.name, description: role.description ?? "", permissions: role.permissions },
      after: clean,
    });
  });
}

export async function deleteRole(actor: CurrentUser, roleId: string): Promise<void> {
  assertOk(canManageAccounts(actorOf(actor)));

  await db.$transaction(async (tx) => {
    await lockAccessChanges(tx, actor.businessId);
    const role = await loadCustomRole(tx, roleId);
    if (role._count.users > 0) {
      const n = role._count.users;
      throw new AccessError(409, `${n} account${n === 1 ? " still has" : "s still have"} this role. Change their roles first.`);
    }
    const roster = await loadAccounts(tx, actor);
    assertOk(checkAccessRemains(roster.accounts, roster.customRoles, { kind: "role", name: role.name, permissions: null }));

    await tx.role.delete({ where: { id: roleId } });
    await recordAudit(tx, { userId: actor.id, action: "role.deleted", entity: "role", entityId: roleId, before: { name: role.name } });
  });
}
