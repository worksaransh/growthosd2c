// Adding a team in one go, against the real database: each person gets their own account and temporary password through the
// same service as the one-at-a-time form, one person failing never stops the others, and nothing about a password is stored.
import bcrypt from "bcryptjs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createTenant, type Tenant } from "@/tests/db/harness";
import type { CurrentUser } from "./current-user";
import { AccessError } from "./errors";
import { resolvePermissions } from "./permissions";
import { listRoleRows } from "./roles";
import { checkSignIn } from "./sign-in";
import { createTeam } from "./team";
import { MAX_TEAM_BATCH } from "./team-batch";

describe("adding a team, against the database", () => {
  let tenant: Tenant;
  let owner: CurrentUser;
  let serial = 0;
  const run = Date.now();
  const email = (label: string) => `team-${label}-${run}-${(serial += 1)}@d2c.local`;
  const person = (label: string, roles: string[] = ["Marketing"], name = "") => ({ email: email(label), name, roles });

  async function actorWith(roles: string[]): Promise<CurrentUser> {
    const found = await db.role.findMany({ where: { name: { in: roles }, businessId: null }, select: { id: true } });
    const address = email("actor");
    const user = await db.user.create({
      data: {
        businessId: tenant.businessId,
        email: address,
        passwordHash: "x",
        isActive: true,
        memberships: { create: { businessId: tenant.businessId } },
        roles: { create: found.map(({ id }) => ({ roleId: id, businessId: tenant.businessId })) },
      },
    });
    return {
      id: user.id,
      businessId: tenant.businessId,
      brands: [{ id: tenant.businessId, name: "TEST team-setup" }],
      email: address,
      name: null,
      roles,
      permissions: [...resolvePermissions(roles)],
      mustChangePassword: false,
      twoStepEnabled: false,
      mustSetUpTwoStep: false,
    };
  }

  beforeAll(async () => {
    tenant = await createTenant("team-setup");
    await listRoleRows(tenant.businessId); // makes sure every built-in role has its row
    owner = await actorWith(["Owner"]);
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("makes an account for each person, each with its own temporary password that signs in", async () => {
    const people = [person("a", ["Marketing"], "Priya Rao"), person("b", ["Operations", "Warehouse"]), person("c", ["Finance"])];
    const results = await createTeam(owner, people);

    expect(results).toHaveLength(3);
    const passwords = results.map((result) => (result.ok ? result.account.temporaryPassword : ""));
    expect(passwords.every((password) => password.length === 16)).toBe(true);
    expect(new Set(passwords).size).toBe(3);

    for (const [index, result] of results.entries()) {
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      expect(result.account.email).toBe(people[index].email);
      const stored = await db.user.findUniqueOrThrow({
        where: { email: people[index].email },
        select: { businessId: true, name: true, isActive: true, mustChangePassword: true, passwordHash: true, roles: { select: { role: { select: { name: true } } } } },
      });
      expect(stored.businessId).toBe(tenant.businessId);
      expect(stored.isActive).toBe(true);
      expect(stored.mustChangePassword).toBe(true); // they choose their own at first sign-in
      expect(stored.roles.map(({ role }) => role.name).sort()).toEqual([...people[index].roles].sort());
      expect(await bcrypt.compare(result.account.temporaryPassword, stored.passwordHash)).toBe(true);
      expect(stored.passwordHash).not.toContain(result.account.temporaryPassword);
    }
    expect((await db.user.findUniqueOrThrow({ where: { email: people[0].email }, select: { name: true } })).name).toBe("Priya Rao");

    const first = await checkSignIn({ email: people[0].email, password: passwords[0] });
    expect(first.ok).toBe(true);
    const crossed = await checkSignIn({ email: people[1].email, password: passwords[0] });
    expect(crossed.ok).toBe(false); // one person's password doesn't open another's account
  });

  it("carries on past a person who can't be added, and says why next to them", async () => {
    const taken = person("taken");
    await createTeam(owner, [taken]);

    const repeated = person("repeat");
    const people = [
      person("fine-1"),
      { ...repeated },
      { ...repeated }, // listed twice
      { ...taken }, // already has an account
      person("bad-role", ["Nonexistent"]),
      { email: "not-an-email", name: "", roles: ["Marketing"] },
      person("no-role", []),
      person("fine-2", ["Analyst"]),
    ];
    const before = await db.user.count({ where: { businessId: tenant.businessId } });
    const results = await createTeam(owner, people);

    expect(results.map((result) => result.ok)).toEqual([true, true, false, false, false, false, false, true]);
    const error = (index: number) => {
      const result = results[index];
      return result.ok ? "" : result.error;
    };
    expect(error(2)).toBe("This email is already in the list above.");
    expect(error(3)).toMatch(/^An account with that email already exists./);
    expect(error(4)).toBe('There is no role called "Nonexistent".');
    expect(error(5)).toBe("That doesn't look like an email address.");
    expect(error(6)).toBe("Choose at least one role.");
    expect(await db.user.count({ where: { businessId: tenant.businessId } })).toBe(before + 3);
  });

  it("won't hand out a role the person adding people may not hand out, but still adds the rest", async () => {
    const admin = await actorWith(["Admin"]);
    const people = [person("wants-owner", ["Owner"]), person("plain", ["Marketing"])];
    const results = await createTeam(admin, people);

    expect(results[0].ok).toBe(false);
    expect(results[0].ok ? "" : results[0].error).toMatch(/Owner/);
    expect(results[1].ok).toBe(true);
    expect(await db.user.findUnique({ where: { email: people[0].email } })).toBeNull();
  });

  it("refuses someone who can't manage accounts, and an empty or oversized list", async () => {
    const marketing = await actorWith(["Marketing"]);
    await expect(createTeam(marketing, [person("nope")])).rejects.toMatchObject({ status: 403 });
    await expect(createTeam(owner, [])).rejects.toBeInstanceOf(AccessError);
    const tooMany = Array.from({ length: MAX_TEAM_BATCH + 1 }, (_, index) => person(`many-${index}`));
    await expect(createTeam(owner, tooMany)).rejects.toMatchObject({ status: 400 });
    expect(await db.user.count({ where: { email: { in: tooMany.map((entry) => entry.email) } } })).toBe(0);
  });

  it("records each account in the audit log without any password in it", async () => {
    const people = [person("audit-1"), person("audit-2")];
    const results = await createTeam(owner, people);
    const made = results.flatMap((result) => (result.ok ? [result.account] : []));
    expect(made).toHaveLength(2);

    const entries = await db.auditLog.findMany({ where: { action: "user.created", entityId: { in: made.map((account) => account.id) } } });
    expect(entries).toHaveLength(2);
    expect(entries.every((entry) => entry.userId === owner.id)).toBe(true);
    const text = JSON.stringify(entries);
    for (const account of made) expect(text).not.toContain(account.temporaryPassword);
  });
});
