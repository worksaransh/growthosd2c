// Throttling for sign-in attempts. Five wrong tries in a row (a wrong password, or a wrong code once the password
// was right) pauses the account for 15 minutes, and after that it allows one try per pause until a sign-in
// succeeds. Without it a 6-digit code could simply be guessed.

export const MAX_FAILED_SIGN_INS = 5;
export const LOCK_MINUTES = 15;

export type LockState = { locked: false } | { locked: true; minutes: number };

export function lockState(lockedUntil: Date | null, now: Date): LockState {
  if (!lockedUntil || lockedUntil.getTime() <= now.getTime()) return { locked: false };
  return { locked: true, minutes: Math.max(1, Math.ceil((lockedUntil.getTime() - now.getTime()) / 60_000)) };
}

/** When a pause that starts at `now` ends. */
export const pauseEnd = (now: Date): Date => new Date(now.getTime() + LOCK_MINUTES * 60_000);

/** What one more failure does to an account that already has `failures` in a row. */
export function afterFailure(failures: number, now: Date): { failedSignIns: number; lockedUntil: Date | null } {
  const failedSignIns = failures + 1;
  const lockedUntil = failedSignIns >= MAX_FAILED_SIGN_INS ? pauseEnd(now) : null;
  return { failedSignIns, lockedUntil };
}
