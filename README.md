# D2C Growth Command Center

A unified BI dashboard for Luxor Office — consolidates Shopify, Meta Ads, Google Ads, Prozo
(fulfillment/shipping), and PayU (payments) data into one place. Phase 1: manual CSV/XLSX
upload. See [`docs/requirements.md`](docs/requirements.md) for the full brief and
[`docs/roadmap.md`](docs/roadmap.md) for milestone status.

## Stack

Next.js 16 (App Router, TypeScript) · PostgreSQL + Prisma 7 · Tailwind CSS + Tremor · Auth.js.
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
   location, set `PG_BIN` to their directory. After a reboot, run `npm run db:start` again.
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
   Open [http://localhost:3000](http://localhost:3000) and sign in.

## Project structure

- `app/` — Next.js App Router. `(app)/` holds every authenticated screen under the shell
  layout; `[...slug]/` is a catch-all that renders an honest empty state for any screen in
  `lib/nav.ts` that doesn't have its own route yet (a real route file takes precedence).
- `auth.ts`, `proxy.ts` — Auth.js config and route protection (`proxy.ts` is Next.js 16's
  renamed `middleware.ts`).
- `components/` — `ui/` (tiles, badges, empty states, popover) and `shell/` (sidebar, header,
  filter bar). `features/` — screen-specific pieces (overview, module empty state).
- `prisma/` — `schema.prisma` (the data model), `migrations/`, and `seed.ts`.
- `lib/` — logic with no UI in it, so it can be reused unchanged when Phase 2 replaces manual
  upload with API sync: `date-range.ts` (global filters), `format.ts` (INR formatting, deltas),
  `nav.ts` (navigation plus each screen's data prerequisites), `requirements.ts`, `kpis.ts`,
  `coverage.ts`, `db.ts`. Unit-tested with `npm test`.
- `scripts/local-db.mjs` — the `db:start`/`db:stop`/`db:status` helper.
  `scripts/reset-admin-password.mjs` — `db:reset-password`.
- `docs/` — requirements, metric definitions, and milestone roadmap. Kept up to date as the
  project progresses.

Other folders (`services/`, `connectors/`, etc.) are added as their milestones reach them
rather than scaffolded empty upfront.
