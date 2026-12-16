// What happens when someone submits the sign-in form. `decideSignIn` is the whole decision as a plain function
// of what is known about the account, so it can be tested without a database; `checkSignIn` gathers those facts,
// asks it, and then does what the answer needs (count a failure, consume a code, note the sign-in).
import bcrypt from "bcryptjs";
import { Prisma } from "@/generated/prisma/client";
import { recordAccountAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { MAX_FAILED_SIGN_INS, lockState, pauseEnd } from "./lockout";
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

/**
 * Takes one of the account's tries, in one database statement, BEFORE the password or the code is looked at. Judging the
 * pause from a reading taken earlier let a burst of parallel guesses all find the account "not paused yet", so every one of
 * them was checked; now only as many get through as the account has tries left, and the rest are refused as paused. The try
 * is counted as a wrong one until it turns out otherwise (see giveBackAttempt and the success path).
 */
async function claimAttempt(userId: string, now: Date): Promise<{ claimed: false } | { claimed: true; failedSignIns: number; pauseEnds: Date }> {
  const pauseEnds = pauseEnd(now);
  const rows = await db.$queryRaw<{ failed_sign_ins: number }[]>(Prisma.sql`
    UPDATE users
    SET failed_sign_ins = failed_sign_ins + 1,
        locked_until = CASE WHEN failed_sign_ins + 1 >= ${MAX_FAILED_SIGN_INS} THEN ${pauseEnds} ELSE locked_until END
    WHERE id = ${userId} AND (locked_until IS NULL OR locked_until <= ${now})
    RETURNING failed_sign_ins`);
  return rows.length === 0 ? { claimed: false } : { claimed: true, failedSignIns: Number(rows[0].failed_sign_ins), pauseEnds };
}

/** The password was right and the code simply hasn't been asked for yet, which is not a wrong try: undo the count (and the pause it started). */
async function giveBackAttempt(userId: string, pauseEnds: Date): Promise<void> {
  await db.$executeRaw(Prisma.sql`
    UPDATE users
    SET failed_sign_ins = GREATEST(failed_sign_ins - 1, 0),
        locked_until = CASE WHEN locked_until = ${pauseEnds} THEN NULL ELSE locked_until END
    WHERE id = ${userId}`);
}

export async function checkSignIn(input: { email: string; password: string; code?: string | null }, now = new Date()): Promise<SignInResult> {
  const account = await db.user.findUnique({
    where: { email: input.email.trim().toLowerCase() },
    include: {
      recoveryCodes: { where: { usedAt: null }, select: { codeHash: true } },
      memberships: { where: { isActive: true }, select: { businessId: true }, take: 1 },
    },
  });
  // An account switched off in every brand it belongs to is disabled, whatever the account's own flag says.
  const usable = account !== null && account.isActive && account.memberships.length > 0;

  // A disabled account isn't counted (nothing to protect, and it would show the account exists); an unknown one has nothing to count.
  let claim: { failedSignIns: number; pauseEnds: Date } | null = null;
  if (account && usable) {
    const taken = await claimAttempt(account.id, now);
    if (!taken.claimed) return { ok: false, reason: "locked" };
    claim = taken;
  }
  const passwordOk = await bcrypt.compare(input.password, account?.passwordHash ?? DUMMY_HASH);

  const decision = decideSignIn(
    account && {
      isActive: usable,
      failedSignIns: account.failedSignIns,
      lockedUntil: null, // the pause was decided by claiming the try, atomically; the reading above may be stale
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
      // Already counted when the try was taken. Said once, when this try is the one that starts the pause; the single tries
      // allowed after it each re-pause the account without a new entry.
      if (claim && claim.failedSignIns === MAX_FAILED_SIGN_INS) {
        await recordAccountAudit(db, { userId: account.id, action: "user.locked", entity: "user", entityId: account.id, after: { email: account.email, until: claim.pauseEnds.toISOString() } });
      }
      return { ok: false, reason: decision.outcome };

    case "locked":
      return { ok: false, reason: "locked" };

    case "two_step_required":
      if (claim) await giveBackAttempt(account.id, claim.pauseEnds);
      return { ok: false, reason: "two_step_required" };

    case "signed_in": {
      // A code can only be used once: whoever consumes it first wins, so two requests can't both sign in with it. The loser
      // stays counted as a wrong try.
      if (decision.usedStep !== null) {
        const taken = await db.user.updateMany({
          where: { id: account.id, OR: [{ twoStepLastStep: null }, { twoStepLastStep: { lt: decision.usedStep } }] },
          data: { twoStepLastStep: decision.usedStep },
        });
        if (taken.count === 0) return { ok: false, reason: "invalid_code" };
      }
      if (decision.usedRecoveryCode !== null) {
        const taken = await db.recoveryCode.updateMany({
          where: { userId: account.id, codeHash: decision.usedRecoveryCode, usedAt: null },
          data: { usedAt: now },
        });
        if (taken.count === 0) return { ok: false, reason: "invalid_code" };
        await recordAccountAudit(db, { userId: account.id, action: "user.recovery_code_used", entity: "user", entityId: account.id, after: { email: account.email } });
      }

      await db.user.update({ where: { id: account.id }, data: { failedSignIns: 0, lockedUntil: null, lastLoginAt: now } });
      return { ok: true, user: { id: account.id, email: account.email, name: account.name, businessId: account.businessId, sessionVersion: account.sessionVersion } };
    }
  }
}
