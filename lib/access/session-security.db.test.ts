// Changing your own security settings ends your other sessions, and a sign-in has a last day: against the real database.
import bcrypt from "bcryptjs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { checkSession } from "./current-user";
import { open } from "./secret-box";
import { SESSION_ABSOLUTE_MS } from "./session-policy";
import { stepAt, totpCode } from "./totp";
import { beginTwoStepSetup, confirmTwoStepSetup, disableTwoStep, regenerateRecoveryCodes } from "./two-step";

process.env.AUTH_SECRET ||= "a-test-auth-secret-that-is-long-enough";
const PASSWORD = "correct horse battery staple";

describe("sessions and security changes, against the database", () => {
  let tenant: Tenant;
  let hash: string;
  let serial = 0;

  beforeAll(async () => {
    tenant = await createTenant("session-security");
    hash = await bcrypt.hash(PASSWORD, 8);
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  async function person() {
    serial += 1;
    const user = await db.user.create({ data: { businessId: tenant.businessId, email: `session${serial}@d2c.local`, passwordHash: hash, isActive: true, memberships: { create: { businessId: tenant.businessId } } } });
    return user.id;
  }
  const version = async (id: string) => (await db.user.findUniqueOrThrow({ where: { id }, select: { sessionVersion: true } })).sessionVersion;
  const sessionOf = (id: string, sv: number, signedAt?: number) => ({ user: { id, sv, signedAt } });

  async function withTwoStep(id: string) {
    await beginTwoStepSetup(id, PASSWORD);
    const user = await db.user.findUniqueOrThrow({ where: { id }, select: { twoStepSecret: true } });
    const secret = open(user.twoStepSecret!);
    return (await confirmTwoStepSetup(id, totpCode(secret, stepAt(new Date())))).recoveryCodes;
  }

  it("turning two-step sign-in on ends every other session of the account", async () => {
    const id = await person();
    const before = await version(id);
    const old = sessionOf(id, before);
    expect((await checkSession(old)).status).toBe("ok");

    await withTwoStep(id);

    expect(await version(id)).toBe(before + 1);
    expect(await checkSession(old)).toEqual({ status: "ended", reason: "changed" });
    expect((await checkSession(sessionOf(id, before + 1))).status).toBe("ok"); // what the session that made the change is re-stamped with
  });

  it("replacing the recovery codes ends the other sessions", async () => {
    const id = await person();
    const codes = await withTwoStep(id);
    const before = await version(id);
    await regenerateRecoveryCodes(id, PASSWORD, codes[0]);
    expect(await version(id)).toBe(before + 1);
    expect(await checkSession(sessionOf(id, before))).toEqual({ status: "ended", reason: "changed" });
  });

  it("turning two-step sign-in off ends the other sessions", async () => {
    const id = await person();
    const codes = await withTwoStep(id);
    const before = await version(id);
    await disableTwoStep(id, PASSWORD, codes[0]);
    expect(await version(id)).toBe(before + 1);
    expect(await checkSession(sessionOf(id, before))).toEqual({ status: "ended", reason: "changed" });
  });

  it("a refused change ends nothing", async () => {
    const id = await person();
    const codes = await withTwoStep(id);
    const before = await version(id);
    await expect(disableTwoStep(id, "the wrong password", codes[0])).rejects.toMatchObject({ status: 400 });
    await expect(regenerateRecoveryCodes(id, PASSWORD, "000000")).rejects.toBeTruthy();
    expect(await version(id)).toBe(before);
  });

  it("a sign-in ends 30 days after it began, but not before", async () => {
    const id = await person();
    const sv = await version(id);
    const now = Date.now();
    expect((await checkSession(sessionOf(id, sv, now - 29 * 24 * 3600_000))).status).toBe("ok");
    expect(await checkSession(sessionOf(id, sv, now - SESSION_ABSOLUTE_MS - 60_000))).toEqual({ status: "ended", reason: "expired" });
    expect((await checkSession(sessionOf(id, sv))).status).toBe("ok"); // a session from before start times were kept
  });
});
