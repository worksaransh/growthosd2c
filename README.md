# D2C Growth Command Center

A unified BI dashboard for Luxor Office — consolidates Shopify, Meta Ads, Google Ads, Prozo
(fulfillment/shipping), and PayU (payments) data into one place. Phase 1: manual CSV/XLSX
upload. See [`docs/requirements.md`](docs/requirements.md) for the full brief and
[`docs/roadmap.md`](docs/roadmap.md) for milestone status.

## Stack

Next.js 16 (App Router, TypeScript) · PostgreSQL + Prisma 7 · Tailwind CSS · Auth.js.
See the approved plan in this repo's Claude Code session history for the full architecture
rationale (tech stack table, schema, import pipeline design).

## Local setup

You need Node 20.9+ and a PostgreSQL install (only its binaries are used — see below).

1. **Install dependencies** (also generates the Prisma client):
   ```bash
   npm install
   ```
2. **Environment** — copy `.env.example` to `.env` and fill in `DATABASE_URL` and `AUTH_SECRET`.
3. **Start the database.** This creates (first run) and starts an isolated Postgres cluster owned
   by this project, using the user, password, port and database name from `DATABASE_URL`. It
   borrows the installed Postgres binaries but never touches any other Postgres install or
   service on the machine, and needs no Docker, WSL, or superuser password.
   ```bash
   npm run db:start
   ```
   Data lives outside the repo (Windows: `%LOCALAPPDATA%\d2c-growth\postgres\data`). Use
   `npm run db:status` / `npm run db:stop`. If the Postgres binaries aren't in the usual
   location, set `PG_BIN` to their directory. After a reboot, run `npm run db:start` again (or just
   `npm run dev`, which starts it). On Windows the server is started with no window, so there is nothing
   to close by accident: closing the console a database runs in is what used to take it down.
   *(Alternative: `docker compose up -d` using `docker-compose.yml`, which needs Docker Desktop
   with WSL2.)*
4. **Create the tables and the first admin user:**
   ```bash
   npm run db:migrate
   SEED_ADMIN_EMAIL=you@example.com SEED_ADMIN_PASSWORD=choose-one npm run db:seed
   ```
   The seed is idempotent and never overwrites an existing user's password. Forgot it? There is
   no change-password screen yet; `npm run db:reset-password -- you@example.com` sets a new one
   at a hidden prompt (add `--generate` for a random one, shown once on screen).
5. **Run the app:**
   ```bash
   npm run dev
   ```
   This one command checks the database (starting it if needed), then runs the **import worker**
   and the web app together, with their output labelled `[worker]` and `[web]`. Ctrl+C stops
   both; the database keeps running. Open [http://localhost:3000](http://localhost:3000) and sign in.

   Uploaded files are validated and imported by the worker, so without it they wait in the queue
   (the screen says so after a few seconds). To run the pieces separately: `npm run dev:web`
   (web app only) and `npm run worker` (worker only).

## Importing data

Data → **Import Center** takes a CSV, TSV or Excel (.xlsx) export and walks it through: pick the
source and report → upload → check the columns → review what was found → import. Nothing is loaded
until you confirm, and every import can be rolled back from **Import History** (which also keeps
the rejected rows as a downloadable CSV).

- Files are checked row by row. Bad rows are set aside with the reason; duplicates within the file,
  totals rows, and a file or period that was imported before are flagged rather than silently
  accepted. Every row of every file is kept in the raw layer (`raw_records`) and traceable to its import.
- A column mapping you confirm can be remembered: the next file with the same headers uses it.
- Originals are stored under `uploads/` (gitignored; override with `UPLOAD_DIR`). Limits: 200 MB
  for CSV/TSV/TXT (`MAX_UPLOAD_MB`), 50 MB for .xlsx. Old `.xls` files must be re-saved as .xlsx or .csv.
- Which reports can be *interpreted* (mapped to fields and loaded into the dashboards) depends on
  the source importers, which are written against real exports. **None exist yet**, so for now an
  upload is checked and stored but the screen says "No importer for this report yet" and no
  dashboard uses it.

## Accounts and roles

Settings → **Users** (Owner and Admin only) creates accounts. A new account gets a temporary password,
shown once (copy it then; it can't be looked up later), and its owner must choose their own at first
sign-in. Accounts are disabled, never deleted. **Roles** are the seven built-in ones (Owner, Admin,
Marketing, Operations, Warehouse, Finance, Analyst) plus custom roles you create from 19 permissions:
one per dashboard area, one per import source, and account management. An account can hold several
roles and gets everything they allow together.

- What each built-in role may do is `lib/access/permissions.ts`. Which permission opens which screen is
  one table, `lib/access/routes.ts`; a screen added to `lib/nav.ts` without a rule there is admin-only
  until someone decides, and a test fails until it has one.
- Enforced on the server, never just in the sidebar: every page, Server Action and `/api/imports`
  route checks again. Account status, roles and the password-change marker are read from the database
  on every request, so disabling an account, changing a role or resetting a password takes effect at
  once, and a password change ends every older session.
- Guard rails: only an Owner can give, remove or act on the Owner role, and only once the account's holder
  has chosen their own password (until then whoever set the account up still knows it); there is always at
  least one active Owner and one active account that can manage accounts, even when two people act at once
  (changes take a per-business database lock, `lib/access/lock.ts`; use it in any new transaction that
  changes accounts or roles); nobody can disable their own account. Turning an account off ends its
  sessions for good: turning it back on needs a fresh sign-in. Every change is in the audit log and shown
  on Settings → Access overview.
- Lost the only Owner's password? `npm run db:reset-password -- you@example.com` (above) still works,
  and ends that account's old sessions.
- The sign-in page (`app/login`, with `features/auth/`) links to **Forgot password** (`/forgot-password`, open
  to signed-out visitors via `proxy.ts`): it explains how a reset works today, through an Owner or Admin
  (Settings → Users → Reset password) or `npm run db:reset-password` on the machine that runs the app, and
  what to do about a lost phone.
- **Two-step sign-in** (the "dynamic password"): account menu → *Two-step sign-in*. Scan a QR code with any
  authenticator app (Google/Microsoft Authenticator, Authy, 1Password…), confirm with a code, and keep the ten
  one-time recovery codes. From then on sign-in asks for the password and then the 6-digit code that changes
  every 30 seconds (RFC 6238, `lib/access/totp.ts`). A code works once (replays are refused); the secret is
  stored encrypted with a key derived from `AUTH_SECRET` (change that secret and people set up again; recovery
  codes still work); recovery codes are stored only as hashes. Turning it off or replacing the recovery codes
  asks for the password and a current code again. An Owner can make it compulsory for everyone (Settings →
  Access overview; anyone without it is sent to set it up, and the import API refuses them until they do), and
  an Owner or Admin can *Reset two-step* for someone who lost their phone, which also ends that person's
  sessions. Five wrong tries in a row (a wrong password, or a wrong code after the right password) pause the
  account for 15 minutes and then allow one try per pause until a sign-in succeeds; an Owner or Admin can
  *Unlock* it, and `db:reset-password` lifts it too. All of this is in the audit log and the activity feed.
- Not built yet: emailed reset links and emailing temporary passwords (hand them over yourself), and SMS or
  email codes (they need a sender to be configured; the authenticator app needs nothing). Roles are not per
  business: this app has one.

## Project structure

- `app/` — Next.js App Router. `(app)/` holds every authenticated screen under the shell
  layout; `[...slug]/` is a catch-all that renders an honest empty state for any screen in
  `lib/nav.ts` that doesn't have its own route yet (a real route file takes precedence).
- `auth.ts`, `proxy.ts` — Auth.js config and route protection (`proxy.ts` is Next.js 16's
  renamed `middleware.ts`).
- `components/` — `ui/` (tiles, badges, buttons, notices, empty states, popover) and `shell/`
  (sidebar, header, filter bar). `features/` — screen-specific pieces (overview, module empty
  state, `imports/` for the Import Center wizard and history table).
- `app/api/imports/` — the import API (upload, mapping, validate, confirm, cancel, rollback,
  rejected-rows download). Routes aren't covered by `proxy.ts`, so each one checks the session itself.
- `prisma/` — `schema.prisma` (the data model), `migrations/`, and `seed.ts`.
- `lib/` — logic with no UI in it, so it can be reused unchanged when Phase 2 replaces manual
  upload with API sync: `date-range.ts` (global filters), `format.ts` (INR formatting, deltas),
  `nav.ts` (navigation plus each screen's data prerequisites), `requirements.ts`, `kpis.ts`,
  `coverage.ts`, `db.ts`. Unit-tested with `npm test`. `lib/imports/` is the import engine
  (parsing, type inference, mapping, validation, the job runner and service layer); a source
  importer is an `ImportDefinition` registered in `lib/imports/registry.ts`.
- `lib/access/` — accounts and roles: the permission catalog and built-in roles, the rules for who may
  change whose account, the services behind Settings, and the database lookup that turns a session
  cookie into a person. Most of it is pure and unit-tested. `features/access/` holds its screens.
- `scripts/dev.mjs` — what `npm run dev` runs (database check, worker, web app).
  `scripts/worker.ts` — the import worker. `scripts/local-db.mjs` — the
  `db:start`/`db:stop`/`db:status` helper. `scripts/reset-admin-password.mjs` — `db:reset-password`.
- `docs/` — requirements, metric definitions, and milestone roadmap. Kept up to date as the
  project progresses.

Other folders (`services/`, `connectors/`, etc.) are added as their milestones reach them
rather than scaffolded empty upfront.
