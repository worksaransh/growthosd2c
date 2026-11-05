import { describe, expect, it } from "vitest";
import { hashRecoveryCode } from "./recovery-codes";
import { decideSignIn, type AccountSnapshot } from "./sign-in";
import { generateSecret, stepAt, totpCode } from "./totp";

const now = new Date("2026-11-05T10:00:00Z");
const step = stepAt(now);
const secret = generateSecret();
// The tests stand in for the secret box: "sealed" is just the secret behind a prefix.
const open = (sealed: string) => {
  if (!sealed.startsWith("sealed:")) throw new Error("unreadable");
  return sealed.slice("sealed:".length);
};
const RECOVERY = "ABCD-EFGH-JKMN-PQRS";

const plain: AccountSnapshot = {
  isActive: true,
  failedSignIns: 0,
  lockedUntil: null,
  twoStepSecret: null,
  twoStepEnabledAt: null,
  twoStepLastStep: null,
  recoveryCodeHashes: [],
};
const twoStep: AccountSnapshot = {
  ...plain,
  twoStepSecret: `sealed:${secret}`,
  twoStepEnabledAt: new Date("2026-11-01T00:00:00Z"),
  recoveryCodeHashes: [hashRecoveryCode(RECOVERY)],
};

const decide = (account: AccountSnapshot | null, passwordOk: boolean, code: string | null = null) => decideSignIn(account, passwordOk, code, now, open);

describe("sign-in without two-step", () => {
  it("lets the right password in", () => {
    expect(decide(plain, true)).toEqual({ outcome: "signed_in", usedStep: null, usedRecoveryCode: null });
  });

  it("refuses a wrong password, an unknown account and a disabled one in exactly the same way", () => {
    expect(decide(plain, false)).toEqual({ outcome: "invalid" });
    expect(decide(null, false)).toEqual({ outcome: "invalid" });
    expect(decide({ ...plain, isActive: false }, true)).toEqual({ outcome: "invalid" });
  });

  it("ignores a code that was sent when the account has no two-step sign-in", () => {
    expect(decide(plain, true, "123456")).toEqual({ outcome: "signed_in", usedStep: null, usedRecoveryCode: null });
  });
});

describe("a paused account", () => {
  const locked = { ...twoStep, failedSignIns: 5, lockedUntil: new Date(now.getTime() + 10 * 60_000) };

  it("refuses everything, the right password and the right code included", () => {
    expect(decide(locked, true, totpCode(secret, step))).toEqual({ outcome: "locked", minutes: 10 });
    expect(decide(locked, false)).toEqual({ outcome: "locked", minutes: 10 });
  });

  it("allows a try again once the pause has run out", () => {
    const expired = { ...locked, lockedUntil: new Date(now.getTime() - 1) };
    expect(decide(expired, true, totpCode(secret, step)).outcome).toBe("signed_in");
  });
});

describe("sign-in with two-step", () => {
  it("asks for the code once the password is right, and not before", () => {
    expect(decide(twoStep, true)).toEqual({ outcome: "two_step_required" });
    expect(decide(twoStep, true, "   ")).toEqual({ outcome: "two_step_required" });
    expect(decide(twoStep, false)).toEqual({ outcome: "invalid" });
    expect(decide(twoStep, false, totpCode(secret, step))).toEqual({ outcome: "invalid" });
  });

  it("lets the current code in, and says which 30-second step it used", () => {
    expect(decide(twoStep, true, totpCode(secret, step))).toEqual({ outcome: "signed_in", usedStep: step, usedRecoveryCode: null });
  });

  it("refuses a wrong code", () => {
    expect(decide(twoStep, true, "000000")).toEqual({ outcome: "invalid_code" });
  });

  it("refuses a code that was already used", () => {
    expect(decide({ ...twoStep, twoStepLastStep: step }, true, totpCode(secret, step))).toEqual({ outcome: "invalid_code" });
  });

  it("lets a recovery code in, whatever the spacing and case, and names the code that was used", () => {
    expect(decide(twoStep, true, RECOVERY)).toEqual({ outcome: "signed_in", usedStep: null, usedRecoveryCode: hashRecoveryCode(RECOVERY) });
    expect(decide(twoStep, true, "abcd efgh jkmn pqrs")).toEqual({ outcome: "signed_in", usedStep: null, usedRecoveryCode: hashRecoveryCode(RECOVERY) });
  });

  it("refuses a recovery code that was already used, or never existed", () => {
    expect(decide({ ...twoStep, recoveryCodeHashes: [] }, true, RECOVERY)).toEqual({ outcome: "invalid_code" });
    expect(decide(twoStep, true, "ZZZZ-ZZZZ-ZZZZ-ZZZZ")).toEqual({ outcome: "invalid_code" });
  });

  it("still takes a recovery code when the stored secret can't be read, but not an app code", () => {
    const unreadable = { ...twoStep, twoStepSecret: "garbled" };
    expect(decide(unreadable, true, totpCode(secret, step))).toEqual({ outcome: "invalid_code" });
    expect(decide(unreadable, true, RECOVERY).outcome).toBe("signed_in");
  });
});
