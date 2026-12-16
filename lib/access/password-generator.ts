// Temporary passwords for new and reset accounts. Server only (it uses node:crypto).
import { randomInt } from "node:crypto";

const LENGTH = 16;
// No look-alikes (0/O, 1/l/I), so a password read out or retyped isn't misread.
const ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generatePassword(): string {
  return Array.from({ length: LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
}
