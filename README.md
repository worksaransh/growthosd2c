# D2C Growth Command Center

A unified BI dashboard for Luxor Office — consolidates Shopify, Meta Ads, Google Ads, Prozo
(fulfillment/shipping), and PayU (payments) data into one place. Phase 1: manual CSV/XLSX
upload. See [`docs/requirements.md`](docs/requirements.md) for the full brief and
[`docs/roadmap.md`](docs/roadmap.md) for milestone status.

## Stack

Next.js 16 (App Router, TypeScript) · PostgreSQL + Prisma · Tailwind CSS + Tremor · Auth.js.
See the approved plan in this repo's Claude Code session history for the full architecture
rationale (tech stack table, schema, import pipeline design).

## Local setup

**Database — two options depending on your machine:**

- **Docker** (`docker-compose.yml`) — needs Docker Desktop with WSL2. If WSL2 isn't enabled,
  this won't start.
  ```bash
  docker compose up -d
  ```
- **Native PostgreSQL for Windows** (what this project currently runs against, since this
  machine doesn't have WSL2 set up) — run `scripts/create-local-db.sql` once against your
  existing PostgreSQL install (`psql -U postgres -h localhost -f scripts/create-local-db.sql`,
  or paste it into pgAdmin's Query Tool). It only creates a new `d2c_app` role and `d2c_growth`
  database of their own — it doesn't touch anything else on the instance.

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Environment variables** — `.env` already exists locally (gitignored); `.env.example`
   documents the shape. `DATABASE_URL` must match whichever option above you used.
3. **Run the dev server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

## Project structure

- `app/` — Next.js App Router pages, layouts, and API routes.
- `prisma/schema.prisma` — the data model (see `docs/requirements.md` for the full entity list).
- `lib/` — shared business logic (metrics engine, db client), kept separate from UI per the
  project's architecture rule: the same calculation code must be reusable when Phase 2 replaces
  manual upload with API sync.
- `docs/` — requirements, metric definitions, and milestone roadmap. Kept up to date as the
  project progresses.

Other folders (`components/`, `services/`, `connectors/`, etc.) are added as their milestones
reach them rather than scaffolded empty upfront.
