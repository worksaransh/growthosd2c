// What happens when someone submits the sign-in form. `decideSignIn` is the whole decision as a plain function
// of what is known about the account, so it can be tested without a database; `checkSignIn` gathers those facts,
// asks it, and then does what the answer needs (count a failure, consume a code, note the sign-in).
import bcrypt from "bcryptjs";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { MAX_FAILED_SIGN_INS, afterFailure, lockState } from "./lockout";
import { hashRecoveryCode, looksLikeRecoveryCode } from "./recovery-codes";
import { open } from "./secret-box";
import { verifyTotp } from "./totp";

// Compared against when the email is unknown, so a failed lookup costs the same as a wrong
// password and the response time doesn't reveal which emails have accounts.
const DUMMY_HASH = "$2b$12$XcSOaeQIWfQ5rOD5EFJB9eYKZAYR75hnvzqeNJec3Ajdr8FSIe/JK";

export type AccountSnapshot = {
  isActive: boolean;
  failedSignIns: number;
  lockedUntil: Date | null;
  /** The authenticator secret as stored (sealed), when two-step sign-in is on for this account. */
  twoStepSecret: string | null;
  twoStepEnabledAt: Date | null;
  twoStepLastStep: number | null;
  /** Hashes of the recovery codes that haven't been used. */
  recoveryCodeHashes: string[];
};

export type Decision =
  | { outcome: "signed_in"; usedStep: number | null; usedRecoveryCode: string | null }
  /** Unknown account, disabled account, or wrong password: deliberately indistinguishable. */
  | { outcome: "invalid" }
  | { outcome: "locked"; minutes: number }
  | { outcome: "two_step_required" }
  | { outcome: "invalid_code" };

export function decideSignIn(
  account: AccountSnapshot | null,
  passwordOk: boolean,
  code: string | null,
  now: Date,
  openSecret: (sealed: string) => string = open,
): Decision {
  if (!account || !account.isActive) return { outcome: "invalid" };

  // Paused accounts refuse everything, even the right password, or the pause would only slow down honest people.
  const lock = lockState(account.lockedUntil, now);
  if (lock.locked) return { outcome: "locked", minutes: lock.minutes };

  if (!passwordOk) return { outcome: "invalid" };
  if (!account.twoStepEnabledAt) return { outcome: "signed_in", usedStep: null, usedRecoveryCode: null };

  const typed = code?.trim() ?? "";
  if (typed === "") return { outcome: "two_step_required" };

  if (looksLikeRecoveryCode(typed)) {
    const hash = hashRecoveryCode(typed);
    return account.recoveryCodeHashes.includes(hash)
      ? { outcome: "signed_in", usedStep: null, usedRecoveryCode: hash }
      : { outcome: "invalid_code" };
  }

  let secret: string;
  try {
    secret = openSecret(account.twoStepSecret ?? "");
  } catch {
    // The stored secret can't be read (the server's AUTH_SECRET changed): only a recovery code can get in.
    return { outcome: "invalid_code" };
  }
  const check = verifyTotp(secret, typed, now, account.twoStepLastStep);
  return check.ok ? { outcome: "signed_in", usedStep: check.step, usedRecoveryCode: null } : { outcome: "invalid_code" };
}

export type SignedInUser = { id: string; email: string; name: string | null; businessId: string; sessionVersion: number };

export type SignInResult =
  | { ok: true; user: SignedInUser }
  | { ok: false; reason: "invalid" | "two_step_required" | "invalid_code" | "locked" };

export async function checkSignIn(input: { email: string; password: string; code?: string | null }, now = new Date()): Promise<SignInResult> {
  const account = await db.user.findUnique({
    where: { email: input.email.trim().toLowerCase() },
    include: { recoveryCodes: { where: { usedAt: null }, select: { codeHash: true } } },
  });
  const passwordOk = await bcrypt.compare(input.password, account?.passwordHash ?? DUMMY_HASH);

  const decision = decideSignIn(
    account && {
      isActive: account.isActive,
      failedSignIns: account.failedSignIns,
      lockedUntil: account.lockedUntil,
      twoStepSecret: account.twoStepSecret,
      twoStepEnabledAt: account.twoStepEnabledAt,
      twoStepLastStep: account.twoStepLastStep,
      recoveryCodeHashes: account.recoveryCodes.map((code) => code.codeHash),
    },
    passwordOk,
    input.code ?? null,
    now,
  );

  if (!account) return { ok: false, reason: "invalid" };

  switch (decision.outcome) {
    case "invalid":
    case "invalid_code":
      // A disabled account isn't counted (nothing to protect, and it would show the account exists).
      if (account.isActive) await registerFailure(account.id, now);
      return { ok: false, reason: decision.outcome };

    case "locked":
    case "two_step_required":
      return { ok: false, reason: decision.outcome };

    case "signed_in": {
      // A code can only be used once: whoever consumes it first wins, so two requests can't both sign in with it.
      if (decision.usedStep !== null) {
        const taken = await db.user.updateMany({
          where: { id: account.id, OR: [{ twoStepLastStep: null }, { twoStepLastStep: { lt: decision.usedStep } }] },
          data: { twoStepLastStep: decision.usedStep },
        });
        if (taken.count === 0) {
          await registerFailure(account.id, now);
          return { ok: false, reason: "invalid_code" };
        }
      }
      if (decision.usedRecoveryCode !== null) {
        const taken = await db.recoveryCode.updateMany({
          where: { userId: account.id, codeHash: decision.usedRecoveryCode, usedAt: null },
          data: { usedAt: now },
        });
        if (taken.count === 0) {
          await registerFailure(account.id, now);
          return { ok: false, reason: "invalid_code" };
        }
        await recordAudit(db, { userId: account.id, action: "user.recovery_code_used", entity: "user", entityId: account.id, after: { email: account.email } });
      }

      await db.user.update({ where: { id: account.id }, data: { failedSignIns: 0, lockedUntil: null, lastLoginAt: now } });
      return { ok: true, user: { id: account.id, email: account.email, name: account.name, businessId: account.businessId, sessionVersion: account.sessionVersion } };
    }
  }
}

async function registerFailure(userId: string, now: Date): Promise<void> {
  // Increment in the database rather than writing a count read earlier, so attempts made at the same moment all count.
  const updated = await db.user.update({ where: { id: userId }, data: { failedSignIns: { increment: 1 } }, select: { email: true, failedSignIns: true } });

  const { lockedUntil } = afterFailure(updated.failedSignIns - 1, now);
  if (!lockedUntil) return;
  await db.user.update({ where: { id: userId }, data: { lockedUntil } });
  // Said once, when the pause starts; the single tries allowed after it each re-pause the account without a new entry.
  if (updated.failedSignIns === MAX_FAILED_SIGN_INS) {
    await recordAudit(db, { userId, action: "user.locked", entity: "user", entityId: userId, after: { email: updated.email, until: lockedUntil.toISOString() } });
  }
}
