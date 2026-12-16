// The sign-in throttle against the real database: tries are taken one at a time in the database, so a burst of parallel
// guesses can't all be judged against the same "not paused yet" reading, and setting up the authenticator app asks for the password.
import bcrypt from "bcryptjs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { AccessError } from "./errors";
import { MAX_FAILED_SIGN_INS } from "./lockout";
import { seal } from "./secret-box";
import { checkSignIn } from "./sign-in";
import { generateSecret } from "./totp";
import { beginTwoStepSetup } from "./two-step";

const PASSWORD = "correct horse battery staple";
const WRONG = "definitely not the password";

describe("sign-in throttling, against the database", () => {
  let tenant: Tenant;
  let hash: string;
  let serial = 0;

  beforeAll(async () => {
    tenant = await createTenant("sign-in-throttle");
    hash = await bcrypt.hash(PASSWORD, 8);
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  async function account(extra: Record<string, unknown> = {}) {
    serial += 1;
    const email = `person${serial}@d2c.local`;
    const user = await db.user.create({ data: { businessId: tenant.businessId, email, passwordHash: hash, isActive: true, memberships: { create: { businessId: tenant.businessId } }, ...extra } });
    return { id: user.id, email };
  }
  const row = (id: string) => db.user.findUniqueOrThrow({ where: { id }, select: { failedSignIns: true, lockedUntil: true, lastLoginAt: true } });
  const reasons = (results: Awaited<ReturnType<typeof checkSignIn>>[]) => results.map((result) => (result.ok ? "ok" : result.reason));
  const count = (list: string[], reason: string) => list.filter((item) => item === reason).length;

  it("lets only as many parallel wrong passwords be checked as the account has tries, and refuses the rest as paused", async () => {
    const { id, email } = await account();
    const results = reasons(await Promise.all(Array.from({ length: 25 }, () => checkSignIn({ email, password: WRONG }))));
    expect(count(results, "invalid")).toBe(MAX_FAILED_SIGN_INS); // checked, and wrong
    expect(count(results, "locked")).toBe(25 - MAX_FAILED_SIGN_INS); // never looked at
    const after = await row(id);
    expect(after.failedSignIns).toBe(MAX_FAILED_SIGN_INS);
    expect(after.lockedUntil!.getTime()).toBeGreaterThan(Date.now());
  });

  it("refuses even the right password while the account is paused", async () => {
    const { email } = await account({ failedSignIns: 5, lockedUntil: new Date(Date.now() + 10 * 60_000) });
    expect(reasons([await checkSignIn({ email, password: PASSWORD })])).toEqual(["locked"]);
  });

  it("lets a single try through once the pause is over, and pauses again if it is wrong", async () => {
    const { id, email } = await account({ failedSignIns: 5, lockedUntil: new Date(Date.now() - 60_000) });
    const later = new Date();
    expect(reasons([await checkSignIn({ email, password: WRONG }, later)])).toEqual(["invalid"]);
    const paused = await row(id);
    expect(paused.failedSignIns).toBe(6);
    expect(paused.lockedUntil!.getTime()).toBeGreaterThan(Date.now());
  });

  it("clears the count and the pause when the right password comes after the pause", async () => {
    const { id, email } = await account({ failedSignIns: 5, lockedUntil: new Date(Date.now() - 60_000) });
    expect(reasons([await checkSignIn({ email, password: PASSWORD })])).toEqual(["ok"]);
    const after = await row(id);
    expect(after.failedSignIns).toBe(0);
    expect(after.lockedUntil).toBeNull();
    expect(after.lastLoginAt).not.toBeNull();
  });

  it("clears earlier wrong tries on a good sign-in", async () => {
    const { id, email } = await account({ failedSignIns: 3 });
    expect(reasons([await checkSignIn({ email, password: PASSWORD })])).toEqual(["ok"]);
    expect((await row(id)).failedSignIns).toBe(0);
  });

  describe("with two-step sign-in on", () => {
    const twoStep = () => ({ twoStepEnabledAt: new Date("2026-11-01T00:00:00Z"), twoStepSecret: seal(generateSecret()) });

    it("doesn't count asking for the code as a wrong try, however many times the password is sent", async () => {
      const { id, email } = await account(twoStep());
      for (let i = 0; i < 12; i += 1) expect(reasons([await checkSignIn({ email, password: PASSWORD })])).toEqual(["two_step_required"]);
      const after = await row(id);
      expect(after.failedSignIns).toBe(0);
      expect(after.lockedUntil).toBeNull();
    });

    it("gives every try back after a burst of correct passwords, even if a few of the burst were turned away while the count was high", async () => {
      const { id, email } = await account(twoStep());
      const results = reasons(await Promise.all(Array.from({ length: 12 }, () => checkSignIn({ email, password: PASSWORD }))));
      expect(results.every((result) => result === "two_step_required" || result === "locked")).toBe(true);
      const after = await row(id);
      expect(after.failedSignIns).toBe(0); // nothing wrong was entered, so nothing stays counted
      expect(after.lockedUntil).toBeNull();
    });

    it("lets only as many parallel wrong codes be checked as the account has tries", async () => {
      const { id, email } = await account(twoStep());
      const results = reasons(await Promise.all(Array.from({ length: 25 }, () => checkSignIn({ email, password: PASSWORD, code: "000000" }))));
      expect(count(results, "invalid_code") + count(results, "ok")).toBe(MAX_FAILED_SIGN_INS);
      expect(count(results, "locked")).toBe(25 - MAX_FAILED_SIGN_INS);
      expect((await row(id)).lockedUntil).not.toBeNull();
    });
  });

  it("says nothing about an account that doesn't exist, and changes nothing", async () => {
    const before = await db.user.count({ where: { businessId: tenant.businessId } });
    const results = reasons(await Promise.all(Array.from({ length: 8 }, () => checkSignIn({ email: "nobody@d2c.local", password: WRONG }))));
    expect(results.every((result) => result === "invalid")).toBe(true);
    expect(await db.user.count({ where: { businessId: tenant.businessId } })).toBe(before);
  });

  it("doesn't count tries on a disabled account", async () => {
    const { id, email } = await account({ isActive: false });
    reasons(await Promise.all(Array.from({ length: 8 }, () => checkSignIn({ email, password: WRONG }))));
    expect((await row(id)).failedSignIns).toBe(0);
  });

  describe("setting up the authenticator app", () => {
    it("asks for the password, and a wrong one counts against the same limit as signing in", async () => {
      const { id } = await account();
      await expect(beginTwoStepSetup(id, WRONG)).rejects.toBeInstanceOf(AccessError);
      const wrong = await db.user.findUniqueOrThrow({ where: { id }, select: { twoStepSecret: true, failedSignIns: true } });
      expect(wrong.twoStepSecret).toBeNull(); // no secret was made for someone who didn't know the password
      expect(wrong.failedSignIns).toBe(1);
    });

    it("hands out a secret once the password is right, not yet in force", async () => {
      const { id } = await account();
      const setup = await beginTwoStepSetup(id, PASSWORD);
      expect(setup.secret.replace(/\s/g, "").length).toBeGreaterThanOrEqual(16);
      expect(setup.qrSvg).toContain("<svg");
      const after = await db.user.findUniqueOrThrow({ where: { id }, select: { twoStepSecret: true, twoStepEnabledAt: true, failedSignIns: true } });
      expect(after.twoStepSecret).not.toBeNull();
      expect(after.twoStepEnabledAt).toBeNull();
      expect(after.failedSignIns).toBe(0);
    });

    it("refuses a wrong password while the account is paused, even for the first try of a setup", async () => {
      const { id } = await account({ failedSignIns: 5, lockedUntil: new Date(Date.now() + 10 * 60_000) });
      await expect(beginTwoStepSetup(id, PASSWORD)).rejects.toMatchObject({ status: 429 });
    });
  });
});
