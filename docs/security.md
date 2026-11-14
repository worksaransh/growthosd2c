# Security notes

What protects the app today, what it does not yet, and the rules to keep. Last updated 2026-11-14. The independent audit is in [audit-2026-11-06.md](./audit-2026-11-06.md).

## Sign-in and sessions

- **Passwords** are stored as bcrypt hashes. Five wrong tries pause an account for 15 minutes; the tries are counted in one SQL statement before any password is checked, so parallel guesses can't all be judged against the same reading.
- **Two-step sign-in** (authenticator app, 6-digit codes, ten recovery codes) can be turned on by anyone and made compulsory by an Owner. The authenticator secret is sealed (AES-256-GCM, a key derived from `AUTH_SECRET`).
- **Session policy** (`lib/access/session-policy.ts`):
  - A session cookie lasts **7 days from the last visit** and is extended at most once a day.
  - A sign-in ends **30 days after it began**, however often the app was opened (`token.signedAt`, checked on every request in `checkSession`). Sessions made before this was tracked count from their next refresh.
  - The cookie is httpOnly and `sameSite=lax`. It is `secure` only when the request arrives over https (Auth.js decides from the request); plain http is how the app runs on this PC today. When it is hosted over https, set the proxy to forward `X-Forwarded-Proto` and review the brand cookie (`lib/access/brand-cookie.ts`), which does not set `secure` yet.
- **Ending sessions.** Every request re-reads the account (active, roles, brand) and compares the session's version with the account's `session_version`. The version goes up, ending every session of the account, when the account is disabled, its password is changed or reset by an admin, its two-step sign-in is reset by an admin, and (new) when the person **turns two-step on or off or replaces the recovery codes**.
  - The person who makes one of those three changes stays signed in: the server action re-stamps their own session with the new version. A refresh only carries the new version with a proof made by the server (HMAC with a key derived from `AUTH_SECRET`, valid two minutes, for that person and that exact version). A refresh asked for by a client, or by an old cookie, has no proof and changes nothing, so an ended session can't bring itself back.
  - If the re-stamp fails, the person is asked to sign in again (the safe direction).
- Not done: a list of a person's sessions with "sign out this one"; per-device session ids; sign-in alerts.

## Platform keys (Settings → Connections)

- Keys are checked with the platform, then sealed (AES-256-GCM with a key of its own, `connection-keys-v1`, derived from `AUTH_SECRET`). They are never sent to a browser: the screen gets the last four characters. Changing `AUTH_SECRET` makes saved keys unreadable; they are replaced on the Connections screen.
- Read-only access is requested wherever the platform allows it. A Shopify Dev Dashboard app's Client ID and secret are exchanged for a 24-hour token kept in memory only.
- A platform's answer is scrubbed of every saved key before it is stored or shown. Only Owners and Admins can add, test, replace or remove a key, and each is in the activity log without the key.
- Server Action arguments are not printed by the development server (`logging.serverFunctions: false`), so a key or password is never written to a terminal.
- Never put a key in chat, a message, an email or a file in the project.

## Data

- Every table that holds business data carries a brand, and every query starts from the signed-in brand. Brand isolation is covered by database tests (`lib/access/brands.db.test.ts`, `lib/connections/connections.db.test.ts`).
- Imported files are kept under `uploads/` (not served), raw rows are kept as they came, and an import is undone exactly from its ledger.
- Backups: a copy of the database is made before every update the launcher applies (`uploads/backups/`, private). There is no scheduled backup yet (see the roadmap).

## Known gaps (also in the roadmap)

- No per-device session list; no email or SMS (so no password-reset email and no sign-in alerts).
- HTTPS and hosting are not set up; the app listens on 127.0.0.1 only.
- The development server prints routes and timings; nothing sensitive, but it is not meant to face the internet.
