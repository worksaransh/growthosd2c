// How long a sign-in lasts, and how the person who just changed their own security settings stays signed in while every other session ends.
//
// Policy (written down in docs/security.md):
//  - A session cookie lasts 7 days from the last visit (it slides: each day's first visit extends it). Someone who doesn't open the app for a week signs in again.
//  - Whatever the activity, a sign-in ends 30 days after it began.
//  - Turning two-step sign-in on or off, or replacing the recovery codes, ends every OTHER session of that account, at once: the account's session
//    version goes up, and the session that made the change is re-stamped with the new version by the server (never on a client's say-so).
import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto";

export const SESSION_IDLE_SECONDS = 7 * 24 * 60 * 60;
export const SESSION_REFRESH_SECONDS = 24 * 60 * 60;
export const SESSION_ABSOLUTE_MS = 30 * 24 * 60 * 60 * 1000;

/** True when a sign-in that began at `signedAt` (ms) has outlived the absolute limit. A session with no start time (made before this was tracked) counts as just begun. */
export function sessionExpired(signedAt: number | undefined, now: number = Date.now()): boolean {
  return typeof signedAt === "number" && now - signedAt > SESSION_ABSOLUTE_MS;
}

// ── Re-stamping the session that made a security change ────────────────────────────────────────
// Auth.js lets whoever holds a session cookie ask for it to be refreshed. Re-reading the session version on every such request would let an ENDED
// session (an old cookie) bring itself back to life, so a refresh only carries the new version when it arrives with a proof that the server made a
// moment ago for this person and this version. Only the server can make one: it is signed with a key derived from AUTH_SECRET.

const PROOF_VALID_MS = 2 * 60 * 1000;
export type Resync = { sv: number; at: number; proof: string };

const key = () => {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set.");
  return Buffer.from(hkdfSync("sha256", secret, "d2c-growth", "session-resync-v1", 32));
};
const sign = (userId: string, sv: number, at: number) => createHmac("sha256", key()).update(`${userId}.${sv}.${at}`).digest("hex");

export function makeResync(userId: string, sv: number, now: number = Date.now()): Resync {
  return { sv, at: now, proof: sign(userId, sv, now) };
}

/** True only for a proof made by this server for this person and for exactly the version the database holds now, within the last two minutes. */
export function checkResync(value: unknown, userId: string, currentSv: number, now: number = Date.now()): value is Resync {
  if (value === null || typeof value !== "object") return false;
  const { sv, at, proof } = value as Partial<Resync>;
  if (typeof sv !== "number" || typeof at !== "number" || typeof proof !== "string") return false;
  if (sv !== currentSv || now - at > PROOF_VALID_MS || at - now > 5_000) return false;
  const expected = Buffer.from(sign(userId, sv, at));
  const given = Buffer.from(proof);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
