// Several brands under one sign-in, against the real database: who can open which brand, the roles a person holds in each, what a brand's
// team can and cannot do to a person who also belongs to other brands, custom roles and the activity log kept per brand, and adding a brand.
import bcrypt from "bcryptjs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { accessOverview } from "./overview";
import { addExistingMember, changeRoles, createAccount, listAccounts, resetPassword, resetTwoStep, setActive, unlockAccount } from "./accounts";
import { listActivity } from "./activity";
import { createBrand } from "./brands";
import { checkSession, type CurrentUser } from "./current-user";
import { AccessError } from "./errors";
import { createRole, deleteRole, listRoleRows, updateRole } from "./roles";
import { checkSignIn } from "./sign-in";

const FILTER = { kind: "all" as const, userId: null, range: null, q: "", page: 1 };
const run = Date.now();
let serial = 0;
const email = (label: string) => `brand-${label}-${run}-${(serial += 1)}@d2c.local`;
const PASSWORD = "a-long-enough-password-1";

describe("several brands under one sign-in", () => {
  let a: Tenant;
  let b: Tenant;
  let hash = "";
  const extraBrands: string[] = [];

  /** A person with a role list in each brand they belong to. `home` is the brand their account was made in. */
  async function person(label: string, roles: Record<string, string[]>, extra: { home?: string; inactive?: string[] } = {}) {
    const brands = Object.keys(roles);
    const home = extra.home ?? brands[0];
    const rows = await db.role.findMany({ where: { businessId: null }, select: { id: true, name: true } });
    const idOf = (name: string) => rows.find((role) => role.name === name)!.id;
    const address = email(label);
    const user = await db.user.create({
      data: {
        businessId: home,
        email: address,
        passwordHash: hash,
        isActive: true,
        memberships: { create: brands.map((businessId) => ({ businessId, isActive: !(extra.inactive ?? []).includes(businessId) })) },
        roles: { create: brands.flatMap((businessId) => roles[businessId].map((name) => ({ businessId, roleId: idOf(name) }))) },
      },
    });
    return { id: user.id, email: address };
  }

  /** The person as the app sees them for a request: the real path from the session to a CurrentUser. */
  async function as(userId: string, preferred: string | null = null): Promise<CurrentUser> {
    const check = await checkSession({ user: { id: userId, sv: 0 } }, preferred);
    if (check.status !== "ok") throw new Error(`session is ${check.status}`);
    return check.user;
  }

  const sessionStatus = async (userId: string, preferred: string | null = null) => (await checkSession({ user: { id: userId, sv: 0 } }, preferred)).status;
  const refusal = async (promise: Promise<unknown>) => {
    try {
      await promise;
    } catch (error) {
      if (error instanceof AccessError) return { status: error.status, message: error.message };
      throw error;
    }
    return null;
  };

  beforeAll(async () => {
    hash = await bcrypt.hash(PASSWORD, 4);
    a = await createTenant("brand-a");
    b = await createTenant("brand-b");
    await listRoleRows(a.businessId); // makes sure every built-in role has its row
  }, 60_000);

  afterAll(async () => {
    for (const businessId of extraBrands) {
      await db.auditLog.deleteMany({ where: { businessId } });
      await db.business.delete({ where: { id: businessId } });
    }
    await a?.dispose();
    await b?.dispose();
  }, 60_000);

  // ── The session: which brand, which roles ─────────────────────────────────────────────────────

  describe("which brand a person is in, and what they may do there", () => {
    it("gives the roles held in the brand being used, and only those: Owner of one brand is nothing in another", async () => {
      const p = await person("session", { [a.businessId]: ["Owner"], [b.businessId]: ["Analyst"] });
      const inA = await as(p.id, a.businessId);
      expect(inA).toMatchObject({ businessId: a.businessId, roles: ["Owner"] });
      expect(inA.permissions).toContain("admin.users");
      expect(inA.brands.map((brand) => brand.id).sort()).toEqual([a.businessId, b.businessId].sort());

      const inB = await as(p.id, b.businessId);
      expect(inB).toMatchObject({ businessId: b.businessId, roles: ["Analyst"] });
      expect(inB.permissions).not.toContain("admin.users");
      expect(inB.permissions).toContain("view.revenue");
    });

    it("uses the brand the account was made in when nothing is picked, and ignores a brand they don't belong to, however it got into the cookie", async () => {
      const p = await person("home", { [a.businessId]: ["Admin"], [b.businessId]: ["Admin"] }, { home: b.businessId });
      expect((await as(p.id)).businessId).toBe(b.businessId);
      const onlyA = await person("only-a", { [a.businessId]: ["Admin"] });
      // The brand exists, the person is not in it: the cookie is a preference, not a pass.
      expect((await as(onlyA.id, b.businessId)).businessId).toBe(a.businessId);
      expect((await as(onlyA.id, "no-such-brand")).businessId).toBe(a.businessId);
    });

    it("drops a brand the person is switched off in, and has nothing to open when they are off everywhere", async () => {
      const p = await person("off", { [a.businessId]: ["Owner"], [b.businessId]: ["Owner"] }, { inactive: [a.businessId] });
      const user = await as(p.id, a.businessId); // asked for the one they are off in
      expect(user.businessId).toBe(b.businessId);
      expect(user.brands.map((brand) => brand.id)).toEqual([b.businessId]);
      await db.membership.updateMany({ where: { userId: p.id }, data: { isActive: false } });
      expect(await sessionStatus(p.id, a.businessId)).toBe("ended");
    });

    it("asks for two-step sign-in when ANY of their brands requires it, whichever brand is open", async () => {
      const p = await person("twostep", { [a.businessId]: ["Owner"], [b.businessId]: ["Owner"] });
      const q = await person("twostep-a-only", { [a.businessId]: ["Owner"] });
      expect((await as(p.id, a.businessId)).mustSetUpTwoStep).toBe(false);
      await db.business.update({ where: { id: b.businessId }, data: { twoStepRequired: true } });
      try {
        expect((await as(p.id, a.businessId)).mustSetUpTwoStep).toBe(true); // brand A doesn't require it, brand B does
        expect((await as(q.id, a.businessId)).mustSetUpTwoStep).toBe(false); // not in B
        await db.user.update({ where: { id: p.id }, data: { twoStepEnabledAt: new Date() } });
        expect((await as(p.id, a.businessId)).mustSetUpTwoStep).toBe(false);
      } finally {
        await db.business.update({ where: { id: b.businessId }, data: { twoStepRequired: false } });
      }
    });

    it("only lets someone sign in who is switched on in at least one brand", async () => {
      const ok = await person("signin-ok", { [a.businessId]: ["Analyst"] });
      expect((await checkSignIn({ email: ok.email, password: PASSWORD })).ok).toBe(true);
      const off = await person("signin-off", { [a.businessId]: ["Analyst"], [b.businessId]: ["Analyst"] }, { inactive: [a.businessId, b.businessId] });
      expect(await checkSignIn({ email: off.email, password: PASSWORD })).toEqual({ ok: false, reason: "invalid" });
      const half = await person("signin-half", { [a.businessId]: ["Analyst"], [b.businessId]: ["Analyst"] }, { inactive: [a.businessId] });
      expect((await checkSignIn({ email: half.email, password: PASSWORD })).ok).toBe(true);
    });
  });

  // ── Each brand's own team ─────────────────────────────────────────────────────────────────────

  describe("a brand's team", () => {
    it("lists the brand's own people with their roles in it, and how many other brands each is in", async () => {
      const both = await person("list-both", { [a.businessId]: ["Marketing"], [b.businessId]: ["Finance"] });
      const justB = await person("list-b", { [b.businessId]: ["Analyst"] });
      const listA = await listAccounts(a.businessId);
      const listB = await listAccounts(b.businessId);
      expect(listA.map((row) => row.email)).toContain(both.email);
      expect(listA.map((row) => row.email)).not.toContain(justB.email);
      expect(listA.find((row) => row.email === both.email)).toMatchObject({ roles: ["Marketing"], otherBrands: 1, isActive: true });
      expect(listB.find((row) => row.email === both.email)).toMatchObject({ roles: ["Finance"], otherBrands: 1 });
      expect(listB.find((row) => row.email === justB.email)).toMatchObject({ roles: ["Analyst"], otherBrands: 0 });
    });

    it("counts people in the overview by membership, per brand", async () => {
      const [ovA, ovB] = await Promise.all([accessOverview(a.businessId), accessOverview(b.businessId)]);
      const rowsA = await listAccounts(a.businessId);
      const rowsB = await listAccounts(b.businessId);
      expect(ovA.accounts.total).toBe(rowsA.length);
      expect(ovB.accounts.total).toBe(rowsB.length);
      expect(ovA.accounts.active).toBe(rowsA.filter((row) => row.isActive).length);
      expect(ovB.accounts.active).toBe(rowsB.filter((row) => row.isActive).length);
    });

    it("refuses to create an account for an email that exists, and says how to give that person this brand instead", async () => {
      const owner = await person("create-owner", { [a.businessId]: ["Owner"] });
      const elsewhere = await person("create-elsewhere", { [b.businessId]: ["Analyst"] });
      const error = await refusal(createAccount(await as(owner.id, a.businessId), { email: elsewhere.email, name: "", roles: ["Analyst"] }));
      expect(error?.status).toBe(409);
      expect(error?.message).toMatch(/Add an existing person/);
    });

    it("gives an existing person this brand with roles chosen here, and touches nothing of theirs elsewhere", async () => {
      const owner = await person("add-owner", { [a.businessId]: ["Owner"] });
      const guest = await person("add-guest", { [b.businessId]: ["Finance", "Analyst"] });
      const before = await db.user.findUniqueOrThrow({ where: { id: guest.id }, select: { passwordHash: true, sessionVersion: true, mustChangePassword: true } });

      const added = await addExistingMember(await as(owner.id, a.businessId), { email: guest.email.toUpperCase(), roles: ["Marketing"] });
      expect(added).toEqual({ id: guest.id, email: guest.email });

      const after = await db.user.findUniqueOrThrow({ where: { id: guest.id }, select: { passwordHash: true, sessionVersion: true, mustChangePassword: true } });
      expect(after).toEqual(before); // no new password, nobody signed out
      expect(await as(guest.id, a.businessId)).toMatchObject({ businessId: a.businessId, roles: ["Marketing"] });
      const inB = await as(guest.id, b.businessId);
      expect(inB.businessId).toBe(b.businessId);
      expect([...inB.roles].sort()).toEqual(["Analyst", "Finance"]);
      const log = await listActivity(a.businessId, FILTER, "Asia/Kolkata");
      expect(log.rows.some((row) => row.action === "user.added_to_brand" && row.about === guest.id)).toBe(true);
    });

    it("refuses an unknown email, someone already in the brand, and a role the person asking may not give", async () => {
      const owner = await person("add2-owner", { [a.businessId]: ["Owner"] });
      const admin = await person("add2-admin", { [a.businessId]: ["Admin"] });
      const inBoth = await person("add2-both", { [a.businessId]: ["Analyst"], [b.businessId]: ["Analyst"] });
      const outsider = await person("add2-outsider", { [b.businessId]: ["Analyst"] });
      const ownerUser = await as(owner.id, a.businessId);
      expect((await refusal(addExistingMember(ownerUser, { email: "nobody@d2c.local", roles: ["Analyst"] })))?.status).toBe(404);
      expect((await refusal(addExistingMember(ownerUser, { email: inBoth.email, roles: ["Analyst"] })))?.status).toBe(409);
      expect((await refusal(addExistingMember(ownerUser, { email: outsider.email, roles: ["Nonexistent"] })))?.status).toBe(400);
      // An Admin can't hand out Owner, here or anywhere.
      expect((await refusal(addExistingMember(await as(admin.id, a.businessId), { email: outsider.email, roles: ["Owner"] })))?.status).toBe(403);
      // Someone switched off in this brand is not quietly switched back on by adding them.
      const off = await person("add2-off", { [a.businessId]: ["Analyst"], [b.businessId]: ["Analyst"] }, { inactive: [a.businessId] });
      expect((await refusal(addExistingMember(ownerUser, { email: off.email, roles: ["Analyst"] })))?.message).toMatch(/switched off/);
    });

    it("changes someone's roles in this brand only", async () => {
      const owner = await person("roles-owner", { [a.businessId]: ["Owner"] });
      const p = await person("roles-p", { [a.businessId]: ["Admin"], [b.businessId]: ["Analyst", "Finance"] });
      await changeRoles(await as(owner.id, a.businessId), p.id, ["Marketing"]);
      expect((await as(p.id, a.businessId)).roles).toEqual(["Marketing"]);
      expect((await as(p.id, b.businessId)).roles.sort()).toEqual(["Analyst", "Finance"]);
    });

    it("switches someone off in this brand only, ends their sessions, and keeps the account on while another brand has them", async () => {
      const owner = await person("off-owner", { [a.businessId]: ["Owner"] });
      const p = await person("off-p", { [a.businessId]: ["Analyst"], [b.businessId]: ["Analyst"] });
      await setActive(await as(owner.id, a.businessId), p.id, false);
      const membership = (businessId: string) => db.membership.findUniqueOrThrow({ where: { userId_businessId: { userId: p.id, businessId } } });
      expect((await membership(a.businessId)).isActive).toBe(false);
      expect((await membership(b.businessId)).isActive).toBe(true);
      const user = await db.user.findUniqueOrThrow({ where: { id: p.id }, select: { isActive: true, sessionVersion: true } });
      expect(user).toEqual({ isActive: true, sessionVersion: 1 }); // still on (brand B), and old sessions are ended
      // The old session is gone (its version no longer matches); a fresh one opens brand B, not the brand they are off in.
      expect(await sessionStatus(p.id, a.businessId)).toBe("ended");
      expect(((await checkSession({ user: { id: p.id, sv: 1 } }, a.businessId)) as { user: CurrentUser }).user.businessId).toBe(b.businessId);

      // Off in the last brand too: the account is off.
      const ownerB = await person("off-owner-b", { [b.businessId]: ["Owner"] });
      await setActive(await as(ownerB.id, b.businessId), p.id, false);
      expect((await db.user.findUniqueOrThrow({ where: { id: p.id }, select: { isActive: true } })).isActive).toBe(false);
      // And on again in one brand turns the account on, and only that brand's access.
      await setActive(await as(owner.id, a.businessId), p.id, true);
      expect((await db.user.findUniqueOrThrow({ where: { id: p.id }, select: { isActive: true } })).isActive).toBe(true);
      expect((await membership(a.businessId)).isActive).toBe(true);
      expect((await membership(b.businessId)).isActive).toBe(false);
    });

    it("keeps at least one Owner in EACH brand, however many brands someone owns", async () => {
      const solo = await createTenant("brand-solo");
      try {
        const sole = await person("solo-owner", { [solo.businessId]: ["Owner"], [a.businessId]: ["Owner"] }, { home: solo.businessId });
        const actor = await as(sole.id, solo.businessId);
        const error = await refusal(changeRoles(actor, sole.id, ["Analyst"]));
        expect(error?.status).toBe(403);
        expect(error?.message).toMatch(/at least one active Owner/);
        // Brand A has other Owners, so the same person may step down there.
        const second = await person("solo-owner2", { [a.businessId]: ["Owner"] });
        await changeRoles(await as(second.id, a.businessId), sole.id, ["Analyst"]);
        expect((await as(sole.id, solo.businessId)).roles).toEqual(["Owner"]);
      } finally {
        await db.auditLog.deleteMany({ where: { userId: { in: (await db.user.findMany({ where: { memberships: { some: { businessId: solo.businessId } } }, select: { id: true } })).map((user) => user.id) } } });
        await db.userRole.deleteMany({ where: { businessId: solo.businessId } });
        await db.membership.deleteMany({ where: { businessId: solo.businessId } });
        await solo.dispose();
      }
    });
  });

  // ── What follows a person into every brand ────────────────────────────────────────────────────

  describe("a password, authenticator or pause is one for all of a person's brands", () => {
    const passwordOf = async (id: string) => (await db.user.findUniqueOrThrow({ where: { id }, select: { passwordHash: true } })).passwordHash;

    it("lets a brand's Admin reset someone who belongs to that brand only", async () => {
      const admin = await person("cred-admin", { [a.businessId]: ["Admin"] });
      const only = await person("cred-only", { [a.businessId]: ["Analyst"] });
      const before = await passwordOf(only.id);
      const reset = await resetPassword(await as(admin.id, a.businessId), only.id);
      expect(reset.temporaryPassword).toHaveLength(16);
      expect(await passwordOf(only.id)).not.toBe(before);
    });

    it("refuses an Admin of one brand who tries to reset the password of someone who is also an Owner of another brand", async () => {
      const admin = await person("cred2-admin", { [a.businessId]: ["Admin"] });
      const target = await person("cred2-target", { [a.businessId]: ["Analyst"], [b.businessId]: ["Owner"] });
      const before = await passwordOf(target.id);
      const actor = await as(admin.id, a.businessId);
      for (const attempt of [() => resetPassword(actor, target.id), () => resetTwoStep(actor, target.id), () => unlockAccount(actor, target.id)]) {
        const error = await refusal(attempt());
        expect(error?.status).toBe(403);
        expect(error?.message).toMatch(/other brands you don't manage/);
      }
      expect(await passwordOf(target.id)).toBe(before);
      const row = await db.user.findUniqueOrThrow({ where: { id: target.id }, select: { sessionVersion: true } });
      expect(row.sessionVersion).toBe(0); // and nobody was signed out
    });

    it("refuses even when the other brand's person is only an Analyst, if the Admin has no standing in that brand", async () => {
      const admin = await person("cred3-admin", { [a.businessId]: ["Admin"] });
      const target = await person("cred3-target", { [a.businessId]: ["Analyst"], [b.businessId]: ["Analyst"] });
      expect((await refusal(resetPassword(await as(admin.id, a.businessId), target.id)))?.status).toBe(403);
    });

    it("allows it for someone who manages every one of the person's brands, with Owner wherever the person is an Owner", async () => {
      const ownerBoth = await person("cred4-owner", { [a.businessId]: ["Owner"], [b.businessId]: ["Owner"] });
      const adminBoth = await person("cred4-admin", { [a.businessId]: ["Admin"], [b.businessId]: ["Admin"] });
      const target = await person("cred4-target", { [a.businessId]: ["Analyst"], [b.businessId]: ["Admin"] });
      const asAdmin = await as(adminBoth.id, a.businessId);
      await resetPassword(asAdmin, target.id); // Admin in both, the person is no Owner anywhere
      const ownerTarget = await person("cred4-owner-target", { [a.businessId]: ["Analyst"], [b.businessId]: ["Owner"] });
      expect((await refusal(resetPassword(asAdmin, ownerTarget.id)))?.status).toBe(403); // Owner in B, and the Admin isn't
      await resetPassword(await as(ownerBoth.id, a.businessId), ownerTarget.id); // an Owner of both may
    });

    it("does not count a brand where the person is switched off", async () => {
      const admin = await person("cred5-admin", { [a.businessId]: ["Admin"] });
      const target = await person("cred5-target", { [a.businessId]: ["Analyst"], [b.businessId]: ["Owner"] }, { inactive: [b.businessId] });
      await resetPassword(await as(admin.id, a.businessId), target.id);
    });

    it("never lets someone reset their own password this way, and an account that isn't in the brand doesn't exist to it", async () => {
      const admin = await person("cred6-admin", { [a.businessId]: ["Admin"] });
      const other = await person("cred6-other", { [b.businessId]: ["Analyst"] });
      const actor = await as(admin.id, a.businessId);
      expect((await refusal(resetPassword(actor, admin.id)))?.status).toBe(400);
      expect((await refusal(resetPassword(actor, other.id)))?.status).toBe(404);
      expect((await refusal(setActive(actor, other.id, false)))?.status).toBe(404);
      expect((await refusal(changeRoles(actor, other.id, ["Admin"])))?.status).toBe(404);
    });
  });

  // ── Custom roles ──────────────────────────────────────────────────────────────────────────────

  describe("custom roles belong to one brand", () => {
    it("are invisible to the other brand, which can neither change nor delete them, and may make its own with the same name", async () => {
      const ownerA = await as((await person("cr-owner-a", { [a.businessId]: ["Owner"] })).id, a.businessId);
      const ownerB = await as((await person("cr-owner-b", { [b.businessId]: ["Owner"] })).id, b.businessId);
      const made = await createRole(ownerA, { name: "Warehouse lead", description: "", permissions: ["view.inventory"] });

      const namesA = (await listRoleRows(a.businessId)).map((role) => role.name);
      const namesB = (await listRoleRows(b.businessId)).map((role) => role.name);
      expect(namesA).toContain("Warehouse lead");
      expect(namesB).not.toContain("Warehouse lead");
      for (const builtIn of ["Owner", "Admin", "Analyst"]) {
        expect(namesA).toContain(builtIn);
        expect(namesB).toContain(builtIn);
      }

      expect((await refusal(updateRole(ownerB, made.id, { name: "Warehouse lead", description: "", permissions: ["view.revenue"] })))?.status).toBe(404);
      expect((await refusal(deleteRole(ownerB, made.id)))?.status).toBe(404);
      expect((await db.role.findUniqueOrThrow({ where: { id: made.id } })).permissions).toEqual(["view.inventory"]);

      const theirs = await createRole(ownerB, { name: "Warehouse lead", description: "", permissions: ["view.revenue"] });
      expect(theirs.id).not.toBe(made.id);
      // Each means what its own brand made it mean.
      const memberA = await person("cr-member-a", { [a.businessId]: ["Analyst"] });
      await changeRoles(ownerA, memberA.id, ["Warehouse lead"]);
      const memberB = await person("cr-member-b", { [b.businessId]: ["Analyst"] });
      await changeRoles(ownerB, memberB.id, ["Warehouse lead"]);
      expect((await as(memberA.id, a.businessId)).permissions).toEqual(["view.inventory"]);
      expect((await as(memberB.id, b.businessId)).permissions).toEqual(["view.revenue"]);
      // A role in use can't be deleted, and a brand can't give a person a role it doesn't have.
      expect((await refusal(deleteRole(ownerA, made.id)))?.status).toBe(409);
      const ownerC = await as((await person("cr-owner-c", { [a.businessId]: ["Owner"] })).id, a.businessId);
      expect((await refusal(changeRoles(ownerC, memberA.id, ["Nonexistent"])))?.status).toBe(400);
      expect(await db.role.count({ where: { name: "Warehouse lead" } })).toBe(2);
    });

    it("counts who holds each role in the brand being looked at, and cannot clash with a built-in name", async () => {
      const ownerA = await as((await person("cr2-owner-a", { [a.businessId]: ["Owner"] })).id, a.businessId);
      expect((await refusal(createRole(ownerA, { name: "owner", description: "", permissions: ["view.revenue"] })))?.status).toBeGreaterThanOrEqual(400);
      const rows = await listRoleRows(a.businessId);
      const analystInA = await db.userRole.count({ where: { businessId: a.businessId, role: { name: "Analyst", businessId: null } } });
      expect(rows.find((role) => role.name === "Analyst")?.users).toBe(analystInA);
      const analystInB = await db.userRole.count({ where: { businessId: b.businessId, role: { name: "Analyst", businessId: null } } });
      expect((await listRoleRows(b.businessId)).find((role) => role.name === "Analyst")?.users).toBe(analystInB);
    });
  });

  // ── The activity log ──────────────────────────────────────────────────────────────────────────

  describe("the activity log is kept per brand", () => {
    it("shows what was done in a brand, whoever did it, and nothing from the other brand", async () => {
      const p = await person("log-p", { [a.businessId]: ["Owner"], [b.businessId]: ["Owner"] });
      const inA = await as(p.id, a.businessId);
      const inB = await as(p.id, b.businessId);
      await createRole(inA, { name: "Only in A", description: "", permissions: ["view.revenue"] });
      await createRole(inB, { name: "Only in B", description: "", permissions: ["view.revenue"] });

      const logA = await listActivity(a.businessId, FILTER, "Asia/Kolkata");
      const logB = await listActivity(b.businessId, FILTER, "Asia/Kolkata");
      const textsA = logA.rows.map((row) => row.text);
      const textsB = logB.rows.map((row) => row.text);
      expect(textsA).toContain("Created the role Only in A");
      expect(textsA).not.toContain("Created the role Only in B");
      expect(textsB).toContain("Created the role Only in B");
      expect(textsB).not.toContain("Created the role Only in A");
      // The same person acted in both, and each brand's log carries only what happened in it.
      expect(logA.rows.filter((row) => row.who === p.email).length).toBeGreaterThan(0);
    });

    it("writes an event about a person's own sign-in once for each brand they belong to", async () => {
      const p = await person("log-own", { [a.businessId]: ["Analyst"], [b.businessId]: ["Analyst"] });
      for (let i = 0; i < 5; i += 1) await checkSignIn({ email: p.email, password: "wrong-password-xx" });
      const rows = await db.auditLog.findMany({ where: { userId: p.id, action: "user.locked" }, select: { businessId: true } });
      expect(rows.map((row) => row.businessId).sort()).toEqual([a.businessId, b.businessId].sort());
    });
  });

  // ── Adding a brand ────────────────────────────────────────────────────────────────────────────

  describe("adding a brand", () => {
    it("makes a new, empty brand whose Owner is the person who added it, and who can open it", async () => {
      const p = await person("new-owner", { [a.businessId]: ["Owner"] });
      const actor = await as(p.id, a.businessId);
      const made = await createBrand(actor, { name: "Brand A Pens", timezone: "Asia/Kolkata", financialYearStart: 4 });
      extraBrands.push(made.id);

      expect(made.name).toBe("Brand A Pens");
      const user = await as(p.id, made.id);
      expect(user).toMatchObject({ businessId: made.id, roles: ["Owner"] });
      expect(user.brands.map((brand) => brand.name).sort()).toEqual([actor.brands.find((brand) => brand.id === a.businessId)!.name, "Brand A Pens"].sort());
      expect(user.permissions).toContain("admin.users");

      // Empty: no orders, no imports, nobody but its Owner.
      expect(await db.order.count({ where: { businessId: made.id } })).toBe(0);
      expect(await db.import.count({ where: { businessId: made.id } })).toBe(0);
      expect((await listAccounts(made.id)).map((row) => row.email)).toEqual([p.email]);
      const log = await listActivity(made.id, FILTER, "Asia/Kolkata");
      expect(log.rows.map((row) => row.text)).toEqual(["Created the brand Brand A Pens"]);
      // The person's brand they came from is untouched.
      expect(await db.membership.count({ where: { businessId: a.businessId, userId: p.id } })).toBe(1);
    });

    it("is for Owners only, and refuses a bad name, a bad time zone and a name they already use", async () => {
      const admin = await person("new-admin", { [a.businessId]: ["Admin"] });
      expect((await refusal(createBrand(await as(admin.id, a.businessId), { name: "Nope", timezone: "Asia/Kolkata", financialYearStart: 4 })))?.status).toBe(403);
      const owner = await as((await person("new-owner2", { [a.businessId]: ["Owner"] })).id, a.businessId);
      expect((await refusal(createBrand(owner, { name: "", timezone: "Asia/Kolkata", financialYearStart: 4 })))?.status).toBe(400);
      expect((await refusal(createBrand(owner, { name: "Somewhere", timezone: "Mars/Olympus", financialYearStart: 4 })))?.status).toBe(400);
      expect((await refusal(createBrand(owner, { name: "Somewhere", timezone: "Asia/Kolkata", financialYearStart: 13 })))?.status).toBe(400);
      const existing = owner.brands.find((brand) => brand.id === a.businessId)!.name;
      expect((await refusal(createBrand(owner, { name: existing.toUpperCase(), timezone: "Asia/Kolkata", financialYearStart: 4 })))?.status).toBe(409);
    });
  });
});
