// Listing roles and managing the custom ones. The built-in roles live in code (see permissions.ts); the
// table only has a row for each so accounts can point at it, and every brand shares them. Custom roles keep their permissions in the row
// and belong to ONE brand: another brand can't see, use, change or delete them, and may make its own with the same name.
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { loadRoster } from "./accounts";
import { rolesOfBrand } from "./brand";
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
  const existing = await db.role.findMany({ where: { businessId: null }, select: { name: true } });
  const have = new Set(existing.map((role) => role.name));
  const missing = BUILT_IN_ROLES.filter((role) => !have.has(role.name));
  if (missing.length > 0) await db.role.createMany({ data: missing.map((role) => ({ name: role.name })), skipDuplicates: true });
}

/** The built-in roles and this brand's own, with how many people hold each IN THIS BRAND. */
export async function listRoleRows(businessId: string): Promise<RoleRow[]> {
  await ensureBuiltInRoles();
  const rows = await db.role.findMany({
    where: rolesOfBrand(businessId),
    select: { id: true, name: true, businessId: true, description: true, permissions: true, _count: { select: { users: { where: { businessId } } } } },
  });
  const byName = new Map(rows.filter((row) => row.businessId === null).map((row) => [row.name, row]));

  const builtIn: RoleRow[] = BUILT_IN_ROLES.map((role) => {
    const row = byName.get(role.name)!;
    return { id: row.id, name: role.name, description: role.description, builtIn: true, permissions: [...role.permissions], users: row._count.users };
  });
  const custom: RoleRow[] = rows
    .filter((row) => row.businessId !== null && !builtInRole(row.name))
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

async function assertNameFree(client: Db, businessId: string, name: string, exceptId?: string): Promise<void> {
  const clash = await client.role.findFirst({
    where: { name: { equals: name, mode: "insensitive" }, ...rolesOfBrand(businessId), ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
  if (clash) throw new AccessError(409, "A role with that name already exists.");
}

/** One of THIS brand's custom roles. Another brand's role doesn't exist as far as this brand is concerned. */
async function loadCustomRole(client: Db, actor: CurrentUser, roleId: string) {
  const role = await client.role.findUnique({
    where: { id: roleId },
    select: { id: true, name: true, businessId: true, description: true, permissions: true, _count: { select: { users: { where: { businessId: actor.businessId } } } } },
  });
  if (!role || (role.businessId !== null && role.businessId !== actor.businessId)) throw new AccessError(404, "That role doesn't exist.");
  if (role.businessId === null || builtInRole(role.name)) throw new AccessError(400, "Built-in roles can't be changed. Create a custom role instead.");
  return role;
}

async function loadAccounts(client: Db, actor: CurrentUser) {
  const roster = await loadRoster(client, actor.businessId);
  return { accounts: roster.accounts, customRoles: roster.customRoles };
}

// Each of these reads and writes inside one transaction that holds the access lock (see lock.ts), so what
// was checked is still true when it is written: no one can be given the role, or lose a permission, in between.

export async function createRole(actor: CurrentUser, input: RoleInput): Promise<{ id: string }> {
  assertOk(canManageAccounts(actorOf(actor)));
  const clean = checkInput(input);

  return db.$transaction(async (tx) => {
    await lockAccessChanges(tx, actor.businessId);
    await assertNameFree(tx, actor.businessId, clean.name);
    const role = await tx.role.create({ data: { ...clean, businessId: actor.businessId }, select: { id: true } });
    await recordAudit(tx, { userId: actor.id, businessId: actor.businessId, action: "role.created", entity: "role", entityId: role.id, after: clean });
    return role;
  });
}

export async function updateRole(actor: CurrentUser, roleId: string, input: RoleInput): Promise<void> {
  assertOk(canManageAccounts(actorOf(actor)));
  const clean = checkInput(input);

  await db.$transaction(async (tx) => {
    await lockAccessChanges(tx, actor.businessId);
    const role = await loadCustomRole(tx, actor, roleId);
    if (clean.name !== role.name) await assertNameFree(tx, actor.businessId, clean.name, role.id);

    const roster = await loadAccounts(tx, actor);
    assertOk(checkAccessRemains(roster.accounts, roster.customRoles, { kind: "role", name: role.name, permissions: clean.permissions }));

    await tx.role.update({ where: { id: roleId }, data: clean });
    await recordAudit(tx, {
      userId: actor.id,
      businessId: actor.businessId,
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
    const role = await loadCustomRole(tx, actor, roleId);
    if (role._count.users > 0) {
      const n = role._count.users;
      throw new AccessError(409, `${n} account${n === 1 ? " still has" : "s still have"} this role. Change their roles first.`);
    }
    const roster = await loadAccounts(tx, actor);
    assertOk(checkAccessRemains(roster.accounts, roster.customRoles, { kind: "role", name: role.name, permissions: null }));

    await tx.role.delete({ where: { id: roleId } });
    await recordAudit(tx, { userId: actor.id, businessId: actor.businessId, action: "role.deleted", entity: "role", entityId: roleId, before: { name: role.name } });
  });
}
