# Phase 1 Roadmap

Implementation order per the project brief — discovery and architecture before code, one
milestone at a time, each as its own clean commit.

| Step | Milestone | Status |
|---|---|---|
| 1 | Inspect provided files | DONE — directory confirmed empty, nothing to inspect yet |
| 2 | Requirement discovery (business fundamentals) | DONE — Business + Operations groups answered, see requirements.md |
| 3 | Data inventory (per uploaded file) | BLOCKED — needs first file uploads |
| 4 | Missing-data checklist | PARTIAL — generic D2C gaps identified in first response; will be refined against real files |
| 5 | Metric definitions | DRAFTED — see [metric-definitions.md](./metric-definitions.md), will firm up as sources confirm which inputs actually exist |
| 6 | Database architecture | APPROVED — see the approved plan; schema itself lands at implementation Milestone 3 below |
| 7 | ERD | Covered by the schema in the approved plan at a domain-grouped level; a full diagram can follow once real models are added at Milestone 3 |
| 8 | Import architecture (upload → detect → preview → map → validate → dedupe → import) | DESIGNED — see approved plan's Import Wizard + Duplicate Handling sections; built at implementation Milestone 5 |
| 9 | Data normalization | Designed (raw_records → normalized tables), built at implementation Milestone 3 onward |
| 10 | Dashboard wireframe | Nav structure approved (see plan); visual wireframe folds into implementation Milestone 4 |
| 11 | UI system | Tailwind + Tremor chosen; built starting implementation Milestone 4 |
| 12 | Phase 1 implementation | **IN PROGRESS** — see the 20-milestone breakdown below |
| 13 | Testing (incl. reconciliation test cases) | NOT STARTED |
| 14 | Data reconciliation | NOT STARTED |
| 15 | Performance optimization | NOT STARTED |
| 16 | Phase 2 API/MCP architecture | NOT STARTED (design-compatible from step 6 onward, built later) |

## Phase 1 Implementation Milestones (from the approved plan)

| # | Milestone | Status |
|---|---|---|
| 1 | Project foundation | DONE for what doesn't need a live DB — Next.js 16 (App Router, TS, Tailwind) scaffolded and verified running in browser; typecheck + lint clean. Prisma 7 wired (schema + `prisma7.config.ts`, connectivity-only, no models yet). Final DB connectivity check still blocked — see below. |
| 2 | Authentication | DONE — Auth.js v5 (beta.32, pinned) + Credentials provider, single env-configured admin login (`AUTH_ADMIN_EMAIL`/`AUTH_ADMIN_PASSWORD_HASH`), JWT session, route protection via `proxy.ts` (Next 16's renamed `middleware.ts`). Full login → protected page → logout loop verified in-browser. Replaced by a real `users` table lookup at Milestone 3 with no change to session/proxy/UI code. |
| 3 | Database (full schema + migrations) | SCHEMA DONE — all ~30 models written in `prisma/schema.prisma` per the approved plan's entity list (plus the design-notes refinements: rollback traceability fields, ad_metrics mixed-depth handling, cost_rules resolution order, SKU-vs-variant identity). Validated and Prisma Client generated successfully. **Migration itself still blocked** on the same DB connectivity issue as Milestone 1 — nothing to apply it against yet. `lib/db.ts` (shared client, using Prisma 7's new mandatory driver-adapter pattern via `@prisma/adapter-pg`) is written and typechecks clean. |
| 4 | Dashboard shell | NOT STARTED |
| 5 | Import Center UI (generic) | NOT STARTED |
| 6–10 | Shopify / Meta / Google / Prozo / PayU importers | NOT STARTED — gated on real sample files |
| 11 | Unified analytics / metrics engine | NOT STARTED |
| 12–16 | Executive / Marketing / Operations / Profitability / Inventory dashboards | NOT STARTED |
| 17 | Alerts | NOT STARTED |
| 18 | Reports | NOT STARTED |
| 19 | Data Quality + Reconciliation screens | NOT STARTED |
| 20 | Testing pass | NOT STARTED |

### Environment notes (local dev machine)

- Docker Desktop is installed but its engine can't start: this machine doesn't have WSL2
  installed, and enabling it requires a restart. Not done without the user's explicit go-ahead.
- PostgreSQL 18 is already installed natively on this machine (Windows service, already
  running) — using that instead of Docker for local dev. `docker-compose.yml` is kept in the
  repo as a working alternative for whenever WSL2 is available.
- A dedicated `d2c_app` role + `d2c_growth` database (isolated from anything else on the
  instance) needs to be created via `scripts/create-local-db.sql`, run by the user against
  their own `postgres` superuser access — the superuser password was deliberately never shared
  into this session.

## Suggested commit/milestone sequence (once implementation starts)

`init-project` → `database-foundation` → `import-engine` → `shopify-import` →
`marketing-import` → `shipping-import` → `payment-import` → `inventory-import` →
`analytics-engine` → `executive-dashboard` → `marketing-dashboard` → `operations-dashboard` →
`profitability-dashboard` → `alerts` → `reports` → `phase-2-connector-framework`

Each is a scoped, reviewable commit — not a single giant change.
