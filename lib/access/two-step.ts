// A person managing their own two-step sign-in (the authenticator app). Turning it off or replacing the recovery
// codes asks for the password and a current code again, so someone who finds a signed-in screen can't weaken the
// account. What an Owner or Admin may do to someone else's lives in accounts.ts.
import { renderSVG } from "uqr";
import { recordAccountAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { AccessError } from "./errors";
import { generateRecoveryCodes, hashRecoveryCode } from "./recovery-codes";
import { open, seal } from "./secret-box";
import { checkSignIn, type SignInResult } from "./sign-in";
import { formatSecret, generateSecret, otpauthUri, verifyTotp } from "./totp";

/** What the authenticator app lists the account under. */
const ISSUER = "D2C Growth";

export type TwoStepStatus = {
  enabled: boolean;
  enabledAt: string | null;
  recoveryCodesLeft: number;
  /** An Owner has made two-step sign-in compulsory. */
  requiredByBusiness: boolean;
};

export type TwoStepSetup = {
  /** The secret in groups of four, for typing into the app by hand. */
  secret: string;
  /** The address the QR code carries. */
  uri: string;
  /** The QR code as an SVG, ready to drop into the page. */
  qrSvg: string;
};

export async function getTwoStepStatus(userId: string): Promise<TwoStepStatus> {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      twoStepEnabledAt: true,
      memberships: { where: { isActive: true }, select: { business: { select: { twoStepRequired: true } } } },
      _count: { select: { recoveryCodes: { where: { usedAt: null } } } },
    },
  });
  return {
    enabled: user.twoStepEnabledAt !== null,
    enabledAt: user.twoStepEnabledAt?.toISOString() ?? null,
    recoveryCodesLeft: user._count.recoveryCodes,
    // One brand requiring it is enough: the sign-in is one for all of a person's brands.
    requiredByBusiness: user.memberships.some(({ business }) => business.twoStepRequired),
  };
}

/**
 * Makes a secret and keeps it, not yet in force: sign-in only asks for a code once the setup has been confirmed. It asks for
 * the password again, with the same limit on wrong tries as signing in: setting up the app decides who can get into the account
 * from then on, so someone who has only found a signed-in screen (or a stolen session) must not be able to enrol their own phone.
 */
export async function beginTwoStepSetup(userId: string, password: string): Promise<TwoStepSetup> {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, twoStepEnabledAt: true } });
  if (user.twoStepEnabledAt) throw new AccessError(409, "Two-step sign-in is already on. Turn it off first if you want to set it up again.");

  const proof = await checkSignIn({ email: user.email, password });
  if (!proof.ok) throw refusal(proof);

  const secret = generateSecret();
  await db.user.update({ where: { id: userId }, data: { twoStepSecret: seal(secret), twoStepLastStep: null } });

  const uri = otpauthUri({ issuer: ISSUER, account: user.email, secret });
  return { secret: formatSecret(secret), uri, qrSvg: renderSVG(uri, { ecc: "M", border: 2 }) };
}

/** Turns two-step sign-in on once the person proves the app is set up by typing a current code. Returns the recovery codes, once. */
export async function confirmTwoStepSetup(userId: string, code: string, now = new Date()): Promise<{ recoveryCodes: string[] }> {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, twoStepSecret: true, twoStepEnabledAt: true } });
  if (user.twoStepEnabledAt) throw new AccessError(409, "Two-step sign-in is already on.");
  if (!user.twoStepSecret) throw new AccessError(400, "Start the setup again to get a new code.");

  let secret: string;
  try {
    secret = open(user.twoStepSecret);
  } catch {
    throw new AccessError(400, "Start the setup again to get a new code.");
  }
  const check = verifyTotp(secret, code, now, null);
  if (!check.ok) {
    throw new AccessError(400, "That code didn't match. Check the 6 digits in the app, and that your phone's clock is set automatically.");
  }

  const recoveryCodes = generateRecoveryCodes();
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { twoStepEnabledAt: now, twoStepLastStep: check.step, sessionVersion: { increment: 1 } } }); // ends every other session
    await tx.recoveryCode.deleteMany({ where: { userId } });
    await tx.recoveryCode.createMany({ data: recoveryCodes.map((recoveryCode) => ({ userId, codeHash: hashRecoveryCode(recoveryCode) })) });
    await recordAccountAudit(tx, { userId, action: "user.two_step_enabled", entity: "user", entityId: userId, after: { email: user.email } });
  });
  return { recoveryCodes };
}

function refusal(result: Extract<SignInResult, { ok: false }>): AccessError {
  switch (result.reason) {
    case "locked":
      return new AccessError(429, "Too many wrong attempts. Try again in a few minutes.");
    case "two_step_required":
      return new AccessError(400, "Enter the 6-digit code from your authenticator app, or a recovery code.");
    case "invalid_code":
      return new AccessError(400, "That code didn't work. Use the current 6 digits from your app, or an unused recovery code.");
    default:
      return new AccessError(400, "Your password isn't right.");
  }
}

/** Password plus a current code (or recovery code): the same proof signing in takes, with the same limit on wrong tries. */
async function proveIdentity(userId: string, password: string, code: string): Promise<{ email: string }> {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } });
  const result = await checkSignIn({ email: user.email, password, code });
  if (!result.ok) throw refusal(result);
  return user;
}

export async function disableTwoStep(userId: string, password: string, code: string): Promise<void> {
  const status = await getTwoStepStatus(userId);
  if (!status.enabled) throw new AccessError(409, "Two-step sign-in is already off.");
  if (status.requiredByBusiness) throw new AccessError(403, "Two-step sign-in is required for everyone here, so it can't be turned off.");

  const user = await proveIdentity(userId, password, code);
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { twoStepSecret: null, twoStepEnabledAt: null, twoStepLastStep: null, sessionVersion: { increment: 1 } } }); // ends every other session
    await tx.recoveryCode.deleteMany({ where: { userId } });
    await recordAccountAudit(tx, { userId, action: "user.two_step_disabled", entity: "user", entityId: userId, after: { email: user.email } });
  });
}

/** Replaces the recovery codes: the old ones stop working. Returns the new ones, once. */
export async function regenerateRecoveryCodes(userId: string, password: string, code: string): Promise<{ recoveryCodes: string[] }> {
  const status = await getTwoStepStatus(userId);
  if (!status.enabled) throw new AccessError(409, "Turn on two-step sign-in first.");

  const user = await proveIdentity(userId, password, code);
  const recoveryCodes = generateRecoveryCodes();
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { sessionVersion: { increment: 1 } } }); // ends every other session
    await tx.recoveryCode.deleteMany({ where: { userId } });
    await tx.recoveryCode.createMany({ data: recoveryCodes.map((recoveryCode) => ({ userId, codeHash: hashRecoveryCode(recoveryCode) })) });
    await recordAccountAudit(tx, { userId, action: "user.recovery_codes_replaced", entity: "user", entityId: userId, after: { email: user.email } });
  });
  return { recoveryCodes };
}
