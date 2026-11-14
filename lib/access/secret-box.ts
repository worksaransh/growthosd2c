// Encrypts the one thing that has to be stored in a form the app can read back: an account's authenticator
// secret. AES-256-GCM, with the key derived from AUTH_SECRET, so a copy of the database on its own can't
// generate anyone's codes. (Changing AUTH_SECRET makes the stored secrets unreadable: people set up again.)
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

const VERSION = "v1";

/** What a sealed value is for. Each purpose gets its own key, so a value sealed for one thing can never be opened as another. */
export const TWO_STEP_PURPOSE = "two-step-secret-v1";

function keyFrom(secret: string, purpose: string): Buffer {
  return Buffer.from(hkdfSync("sha256", secret, "d2c-growth", purpose, 32));
}

function secretFromEnv(): string {
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set, so two-step secrets can't be protected.");
  return secret;
}

/** `v1.<iv>.<ciphertext>.<tag>`, each part base64url. */
export function seal(plain: string, secret: string = secretFromEnv(), purpose: string = TWO_STEP_PURPOSE): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFrom(secret, purpose), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [VERSION, iv.toString("base64url"), body.toString("base64url"), cipher.getAuthTag().toString("base64url")].join(".");
}

/** Throws if the value was tampered with, or sealed with a different AUTH_SECRET. */
export function open(sealed: string, secret: string = secretFromEnv(), purpose: string = TWO_STEP_PURPOSE): string {
  const [version, iv, body, tag] = sealed.split(".");
  if (version !== VERSION || !iv || !body || !tag) throw new Error("Unreadable sealed value.");
  const decipher = createDecipheriv("aes-256-gcm", keyFrom(secret, purpose), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
}
