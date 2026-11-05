// Time-based one-time passwords (RFC 6238), the "dynamic password" an authenticator app shows: a 6-digit code
// that changes every 30 seconds. SHA-1, 6 digits and a 30-second step are what Google Authenticator, Microsoft
// Authenticator, Authy, 1Password and the rest all assume, so nothing here is configurable on purpose.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const TOTP_DIGITS = 6;
export const TOTP_PERIOD_SECONDS = 30;
/** How many steps either side of now still count, so a phone clock that is a little off doesn't lock someone out. */
export const TOTP_WINDOW = 1;

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

/** Reads a base32 secret as people paste it: any case, with spaces, dashes or `=` padding. */
export function base32Decode(text: string): Buffer {
  const clean = text.toUpperCase().replace(/[\s=-]+/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    const index = BASE32.indexOf(char);
    if (index === -1) throw new Error("Not a valid base32 secret.");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** A fresh 160-bit secret, as base32 (32 characters). */
export function generateSecret(): string {
  return base32Encode(randomBytes(20));
}

/** The secret in groups of four, which is easier to read off a screen and type into an app. */
export function formatSecret(secret: string): string {
  return secret.replace(/(.{4})/g, "$1 ").trim();
}

export function stepAt(date: Date): number {
  return Math.floor(date.getTime() / 1000 / TOTP_PERIOD_SECONDS);
}

/** RFC 4226's HOTP: the code for one counter value. */
function hotp(secret: Buffer, counter: number): string {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", secret).update(message).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) | ((digest[offset + 1] & 0xff) << 16) | ((digest[offset + 2] & 0xff) << 8) | (digest[offset + 3] & 0xff);
  return String(binary % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, "0");
}

/** The code an authenticator app shows for this secret during `step`. */
export function totpCode(secret: string, step: number): string {
  return hotp(base32Decode(secret), step);
}

export type TotpCheck = { ok: true; step: number } | { ok: false };

/**
 * Checks what someone typed against the codes for the steps around `now`. `lastStep` is the newest step a
 * code was already accepted for: that code and anything older is refused, so a code that was seen over a
 * shoulder (or intercepted) can't be used a second time within its 30 seconds.
 */
export function verifyTotp(secret: string, typed: string, now: Date, lastStep: number | null): TotpCheck {
  const digits = typed.replace(/[\s-]+/g, "");
  if (!new RegExp(`^\\d{${TOTP_DIGITS}}$`).test(digits)) return { ok: false };

  const key = base32Decode(secret);
  const given = Buffer.from(digits);
  const current = stepAt(now);

  let accepted: number | null = null;
  // Every step in the window is always compared, in constant time, so how long this takes says nothing about which one matched.
  for (let step = current - TOTP_WINDOW; step <= current + TOTP_WINDOW; step++) {
    const matches = timingSafeEqual(Buffer.from(hotp(key, step)), given);
    if (matches && (lastStep === null || step > lastStep) && (accepted === null || step > accepted)) accepted = step;
  }
  return accepted === null ? { ok: false } : { ok: true, step: accepted };
}

/** The address a QR code carries; scanning it adds the account to the app. */
export function otpauthUri(args: { issuer: string; account: string; secret: string }): string {
  const label = `${encodeURIComponent(args.issuer)}:${encodeURIComponent(args.account)}`;
  const query = new URLSearchParams({
    secret: args.secret,
    issuer: args.issuer,
    algorithm: "SHA1",
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD_SECONDS),
  });
  return `otpauth://totp/${label}?${query}`;
}
