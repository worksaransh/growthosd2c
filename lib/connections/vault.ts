// Where a platform's keys are kept. They are sealed (AES-256-GCM, a key of their own derived from AUTH_SECRET) before they reach the database, opened
// only by the program that reads the platform, and never sent to a browser: the screens get a hint (the last few characters) and nothing more.
import { open, seal } from "@/lib/access/secret-box";
import { SPECS, type ConnectionSource } from "./catalog";

const PURPOSE = "connection-keys-v1";

export const sealKeys = (keys: Record<string, string>): string => seal(JSON.stringify(keys), undefined, PURPOSE);

export function openKeys(sealed: string): Record<string, string> {
  const parsed: unknown = JSON.parse(open(sealed, undefined, PURPOSE));
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("The saved keys can't be read.");
  return Object.fromEntries(Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
}

/** "…a1b2": enough to tell two saved keys apart, far too little to use. Short keys show nothing. */
export function hintOf(source: ConnectionSource, keys: Record<string, string>): string | null {
  const value = SPECS[source].keys.filter((field) => field.secret).map((field) => keys[field.key]).find((text) => text && text.length >= 12);
  return value ? `…${value.slice(-4)}` : null;
}

/** Takes every saved key out of a message (an error from a platform can repeat what was sent), so none reaches a log or a screen. */
export function scrub(message: string, keys: Record<string, string>): string {
  let out = message;
  for (const value of Object.values(keys)) if (value.length >= 6) out = out.split(value).join("[key]");
  return out.slice(0, 500);
}
