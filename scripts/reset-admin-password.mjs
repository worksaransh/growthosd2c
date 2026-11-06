// Sets a new password for an existing user. There is no change-password screen yet, so this is the
// way back in after a forgotten password. Only the bcrypt hash is stored, and the password is never
// a command-line argument.
//
//   npm run db:reset-password -- you@example.com              type a new one at a hidden prompt
//   npm run db:reset-password -- you@example.com --generate   set a random one and show it once
//   npm run db:reset-password -- you@example.com --clear-two-step   also turn off two-step sign-in (lost phone and recovery codes)
import { randomInt } from "node:crypto";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import bcrypt from "bcryptjs";
import pg from "pg";

const MIN_LENGTH = 10;
const MAX_BYTES = 72; // bcrypt silently ignores anything past this
const GENERATED_LENGTH = 16;
const GENERATED_ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no look-alikes

function generatePassword() {
  return Array.from({ length: GENERATED_LENGTH }, () => GENERATED_ALPHABET[randomInt(GENERATED_ALPHABET.length)]).join("");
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
  if (password.length < MIN_LENGTH) throw new Error(`Password must be at least ${MIN_LENGTH} characters. Nothing was changed.`);
  if (Buffer.byteLength(password) > MAX_BYTES) throw new Error(`Password must be at most ${MAX_BYTES} bytes. Nothing was changed.`);
  if (password !== (await askHidden("Type it again: "))) throw new Error("The two entries didn't match. Nothing was changed.");
  return password;
}

async function main() {
  const args = process.argv.slice(2);
  const generate = args.includes("--generate");
  const clearTwoStep = args.includes("--clear-two-step");
  const email = (args.find((arg) => !arg.startsWith("--")) ?? process.env.SEED_ADMIN_EMAIL ?? "").trim().toLowerCase();
  if (!email) throw new Error("Usage: npm run db:reset-password -- <email> [--generate] [--clear-two-step]");
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set (run via npm, which loads .env).");
  // Passwords are only typed at, or shown on, a real terminal: never into a pipe or a captured log.
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error("Run this in an interactive terminal.");

  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const found = await client.query("SELECT 1 FROM users WHERE email = $1", [email]);
    if (found.rowCount === 0) throw new Error(`No user with email ${email}.`);

    const password = generate ? generatePassword() : await readNewPassword(email);
    // Bumping session_version also ends any session signed in with the old password; clearing the failed-attempt count lifts a pause.
    await client.query("UPDATE users SET password_hash = $1, session_version = session_version + 1, failed_sign_ins = 0, locked_until = NULL, updated_at = now() WHERE email = $2", [
      await bcrypt.hash(password, 12),
      email,
    ]);
    console.log(`Password updated for ${email}.`);
    if (clearTwoStep) {
      // The way back in for someone who lost both their phone and their recovery codes (an Owner is the only person who could reset
      // another Owner, so a business with one Owner would otherwise have no way in). They set the app up again after signing in.
      await client.query("UPDATE users SET two_step_secret = NULL, two_step_enabled_at = NULL, two_step_last_step = NULL WHERE email = $1", [email]);
      await client.query("DELETE FROM recovery_codes WHERE user_id = (SELECT id FROM users WHERE email = $1)", [email]);
      console.log(`Two-step sign-in turned off for ${email}.`);
    }
    if (generate) console.log(`New password (shown once, copy it now):\n\n  ${password}\n`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
