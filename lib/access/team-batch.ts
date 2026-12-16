// Adding a team in one go: how big a batch may be, how each row is checked, and the sign-in details that are handed out
// afterwards. Plain functions with no database or crypto in them, so the screen and the server share them and the rules are
// easy to test. No password is made here: each account gets its own temporary one from `createAccount`.
import { csvLine } from "@/lib/imports/csv-out";
import { normalizeEmail, validateDisplayName, validateEmail, validateRoleSelection } from "./rules";

export const MAX_TEAM_BATCH = 25;

export type TeamPerson = { email: string; name: string; roles: string[] };

/**
 * What is wrong with each person, in the order given: a message, or null when the row is fine. Rows are checked on their
 * own, and an email that an earlier row already has is refused (the earlier one is the one that counts).
 */
export function checkTeamRows(people: readonly TeamPerson[], roleNames: readonly string[]): (string | null)[] {
  const seen = new Set<string>();
  return people.map((person) => {
    const email = normalizeEmail(person.email);
    const problem = validateEmail(email) ?? validateDisplayName(person.name) ?? validateRoleSelection(person.roles, roleNames);
    if (problem) return problem;
    if (seen.has(email)) return "This email is already in the list above.";
    seen.add(email);
    return null;
  });
}

// ── The address to hand out ────────────────────────────────────────────────────────────────────

const LOOPBACK = /^(localhost|127(\.\d{1,3}){3}|\[::1\])(:\d+)?$/i;
const PRIVATE_NETWORK = /^(10(\.\d{1,3}){3}|192\.168(\.\d{1,3}){2}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2})(:\d+)?$/;

/** "https://dash.example.com" from a request's host (and the protocol a proxy forwarded). This computer and home or office networks default to http. */
export function originFrom(host: string | null | undefined, forwardedProto?: string | null): string {
  const clean = (host ?? "").trim();
  if (!clean || /[\s/\\@]/.test(clean)) return "";
  const forwarded = forwardedProto?.split(",")[0]?.trim().toLowerCase();
  const plain = LOOPBACK.test(clean) || PRIVATE_NETWORK.test(clean);
  return `${forwarded === "http" || forwarded === "https" ? forwarded : plain ? "http" : "https"}://${clean}`;
}

/** The sign-in address to hand out: what was typed, tidied so it ends in /login. Nothing typed gives nothing. */
export function signInAddress(typed: string): string {
  const base = typed.trim().replace(/\/+$/, "").replace(/\/login$/i, "").replace(/\/+$/, "");
  if (base === "") return "";
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(base)) return `${base}/login`;
  const host = base.split("/")[0];
  return `${LOOPBACK.test(host) || PRIVATE_NETWORK.test(host) ? "http" : "https"}://${base}/login`;
}

/** An address that only opens on the computer running the app, so a teammate can't use it. */
export function opensOnlyHere(address: string): boolean {
  const host = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]*)/i.exec(address.trim())?.[1] ?? "";
  return LOOPBACK.test(host);
}

// ── The sign-in details ────────────────────────────────────────────────────────────────────────

export type SheetLine = { name: string; email: string; password: string; roles: string[] };

const HEADINGS = ["Name", "Sign-in ID (email)", "Temporary password", "Role", "Sign-in address"];

/** The list as a CSV file to open in Excel or Sheets. The byte-order mark makes Excel read it as UTF-8, so Indian names survive. */
export function sheetCsv(lines: readonly SheetLine[], address: string): string {
  return "﻿" + csvLine(HEADINGS) + lines.map((line) => csvLine([line.name, line.email, line.password, line.roles.join(", "), address])).join("");
}

/** The same list as tab-separated text, which pastes into a spreadsheet as a table. */
export function sheetText(lines: readonly SheetLine[], address: string): string {
  const clean = (value: string) => value.replace(/[\t\r\n]+/g, " ");
  return [HEADINGS, ...lines.map((line) => [line.name, line.email, line.password, line.roles.join(", "), address])].map((row) => row.map(clean).join("\t")).join("\n");
}

/** What to send one person: only their own sign-in, so no one is handed anyone else's password. */
export function personMessage(line: SheetLine, address: string): string {
  return [
    "Your sign-in for the D2C Growth Command Center",
    ...(address ? [`Address: ${address}`] : []),
    `ID: ${line.email}`,
    `Temporary password: ${line.password}`,
    "You'll choose your own password the first time you sign in.",
  ].join("\n");
}
