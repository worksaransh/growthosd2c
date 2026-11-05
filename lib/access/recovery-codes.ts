// Recovery codes: one-time codes that stand in for the authenticator app when the phone is lost. Each is
// 80 bits of randomness, so storing only a SHA-256 of it is enough: there is nothing short to guess.
import { createHash, randomInt } from "node:crypto";

// No 0/O or 1/I: these get read off a printout or a screen and typed in.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const RECOVERY_CODE_COUNT = 10;
const LENGTH = 16;

/** `ABCD-EFGH-JKMN-PQRS`. */
export function generateRecoveryCode(): string {
  let raw = "";
  for (let i = 0; i < LENGTH; i++) raw += ALPHABET[randomInt(ALPHABET.length)];
  return raw.replace(/(.{4})(?=.)/g, "$1-");
}

export function generateRecoveryCodes(count = RECOVERY_CODE_COUNT): string[] {
  return Array.from({ length: count }, generateRecoveryCode);
}

/** What someone typed, reduced to the code itself: upper case, with the spaces and dashes taken out. */
export function normalizeRecoveryCode(typed: string): string {
  return typed.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Whether the text is shaped like a recovery code, as opposed to the 6 digits from the app. */
export function looksLikeRecoveryCode(typed: string): boolean {
  const code = normalizeRecoveryCode(typed);
  return code.length === LENGTH && [...code].every((char) => ALPHABET.includes(char));
}

export function hashRecoveryCode(typed: string): string {
  return createHash("sha256").update(normalizeRecoveryCode(typed)).digest("hex");
}
