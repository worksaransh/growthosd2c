// Sets a new password for an existing user. There is no change-password email yet, so this is the way
// back in after a forgotten password. Only the bcrypt hash is stored in the database, and a password
// is never a command-line argument.
//
// A fixed password you can read and change yourself. It lives in .env.admin (git-ignored, never
// committed) and is never printed:
//   npm run db:set-password                              apply the password saved in .env.admin
//   npm run db:set-password -- --new you@example.com     make a random password, save it in .env.admin and apply it
//   (to change it: edit ADMIN_PASSWORD in .env.admin, save, then run npm run db:set-password again)
//
// Or without a file:
//   npm run db:reset-password -- you@example.com              type a new one at a hidden prompt
//   npm run db:reset-password -- you@example.com --generate   set a random one and show it once
//   npm run db:reset-password -- you@example.com --clear-two-step   also turn off two-step sign-in (lost phone and recovery codes)
import { randomInt } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import pg from "pg";

const MIN_LENGTH = 10;
const MAX_BYTES = 72; // bcrypt silently ignores anything past this
const GENERATED_LENGTH = 16;
const GENERATED_ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no look-alikes
const SAVED_FILE = fileURLToPath(new URL("../.env.admin", import.meta.url));

function generatePassword() {
  return Array.from({ length: GENERATED_LENGTH }, () => GENERATED_ALPHABET[randomInt(GENERATED_ALPHABET.length)]).join("");
}

function checkPassword(password) {
  if (password.length < MIN_LENGTH) throw new Error(`Password must be at least ${MIN_LENGTH} characters. Nothing was changed.`);
  if (Buffer.byteLength(password) > MAX_BYTES) throw new Error(`Password must be at most ${MAX_BYTES} bytes. Nothing was changed.`);
}

/**
 * Reads the KEY=value lines of .env.admin, or returns null when the file isn't there. The value is
 * everything after the first "=", so a password may hold #, $ or spaces without any quoting (a pair of
 * matching quotes around it is dropped). A general .env parser would cut a password at its first "#".
 */
function readSavedFile() {
  if (!existsSync(SAVED_FILE)) return null;
  const saved = {};
  for (const line of readFileSync(SAVED_FILE, "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Z_]+)\s*=(.*)$/.exec(line);
    if (!match) continue;
    let value = match[2].trim();
    if (value.length >= 2 && (value[0] === '"' || value[0] === "'") && value.endsWith(value[0])) value = value.slice(1, -1);
    saved[match[1]] = value;
  }
  return saved;
}

function savedFileText(email, password) {
  return [
    "# The first admin's sign-in. This file stays on this computer (it is git-ignored): never commit it or send it to anyone.",
    "# To change the password: edit the ADMIN_PASSWORD line, save, then run   npm run db:set-password",
    `# Everything after "ADMIN_PASSWORD=" is the password (at least ${MIN_LENGTH} characters). No quotes needed, spaces and # are fine.`,
    `ADMIN_EMAIL=${email}`,
    `ADMIN_PASSWORD=${password}`,
    "",
  ].join("\n");
}

function askHidden(question) {
  return new Promise((resolve) => {
    let muted = false;
    const output = new Writable({
      write(chunk, encoding, callback) {
        if (!muted) process.stdout.write(chunk, encoding);
        callback();
      },
    });
    const rl = createInterface({ input: process.stdin, output, terminal: true });
    rl.on("SIGINT", () => {
      process.stdout.write("\nCancelled. Nothing was changed.\n");
      process.exit(130);
    });
    process.stdout.write(question);
    muted = true;
    rl.question("", (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
  });
}

async function readNewPassword(email) {
  const password = await askHidden(`New password for ${email} (at least ${MIN_LENGTH} characters): `);
  checkPassword(password);
  if (password !== (await askHidden("Type it again: "))) throw new Error("The two entries didn't match. Nothing was changed.");
  return password;
}

async function main() {
  const args = process.argv.slice(2);
  const fresh = args.includes("--new");
  const useFile = args.includes("--saved") || fresh;
  const generate = args.includes("--generate");
  const clearTwoStep = args.includes("--clear-two-step");
  const file = useFile ? readSavedFile() : null;
  const usage = useFile
    ? "Usage: npm run db:set-password   (or, the first time: npm run db:set-password -- --new <email>)"
    : "Usage: npm run db:reset-password -- <email> [--generate] [--clear-two-step]";
  const email = (args.find((arg) => !arg.startsWith("--")) ?? file?.ADMIN_EMAIL ?? process.env.SEED_ADMIN_EMAIL ?? "").trim().toLowerCase();
  if (useFile && !fresh && !file) throw new Error(`There is no .env.admin yet. Make one with: npm run db:set-password -- --new ${email || "<email>"}`);
  if (!email) throw new Error(usage);
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set (run via npm, which loads .env).");
  // A typed or shown password only ever appears on a real terminal: never in a pipe or a captured log. The saved-file modes
  // neither ask for nor print a password, so they run anywhere.
  if (!useFile && (!process.stdin.isTTY || !process.stdout.isTTY)) throw new Error("Run this in an interactive terminal.");

  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const found = await client.query("SELECT 1 FROM users WHERE email = $1", [email]);
    if (found.rowCount === 0) throw new Error(`No user with email ${email}.`);

    let password;
    if (fresh) {
      password = generatePassword();
    } else if (useFile) {
      password = file.ADMIN_PASSWORD ?? "";
      if (!password) throw new Error("ADMIN_PASSWORD is empty in .env.admin. Nothing was changed.");
      checkPassword(password);
    } else {
      password = generate ? generatePassword() : await readNewPassword(email);
    }
    // The file is written first: if the database update then fails, `npm run db:set-password` applies it again later.
    if (fresh) writeFileSync(SAVED_FILE, savedFileText(email, password), { mode: 0o600 });

    // Bumping session_version also ends any session signed in with the old password; clearing the failed-attempt count lifts a pause.
    // A password kept in .env.admin is a fixed one, so it isn't followed by a forced change at the next sign-in.
    await client.query(
      `UPDATE users SET password_hash = $1, session_version = session_version + 1, failed_sign_ins = 0, locked_until = NULL,
         must_change_password = must_change_password AND NOT $3, updated_at = now() WHERE email = $2`,
      [await bcrypt.hash(password, 12), email, useFile],
    );
    console.log(`Password updated for ${email}.`);
    if (useFile) {
      console.log(`The password in .env.admin (${password.length} characters) is now the one to sign in with. It is not shown here: open .env.admin to read it.`);
    }
    if (clearTwoStep) {
      // The way back in for someone who lost both their phone and their recovery codes (an Owner is the only person who could reset
      // another Owner, so a business with one Owner would otherwise have no way in). They set the app up again after signing in.
      await client.query("UPDATE users SET two_step_secret = NULL, two_step_enabled_at = NULL, two_step_last_step = NULL WHERE email = $1", [email]);
      await client.query("DELETE FROM recovery_codes WHERE user_id = (SELECT id FROM users WHERE email = $1)", [email]);
      console.log(`Two-step sign-in turned off for ${email}.`);
    }
    if (generate && !useFile) console.log(`New password (shown once, copy it now):\n\n  ${password}\n`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
