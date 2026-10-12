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
| 1 | Project foundation | DONE — Next.js 16 (App Router, TS, Tailwind), Prisma 7 wired, local Postgres running via `npm run db:start`; `next build` passes. |
| 2 | Authentication | DONE — Auth.js v5 (beta.32, pinned) + Credentials provider, JWT session, route protection via `proxy.ts` (Next 16's renamed `middleware.ts`). Login now checks the real `users` table (bcrypt, timing-equalized for unknown emails); session carries `id` + `businessId`. Verified in-browser: wrong password rejected, right one accepted, sign-out works. |
| 3 | Database (full schema + migrations) | DONE — 35 tables / 10 enums in the `init` migration, applied. Includes the design-notes refinements (rollback traceability fields, ad_metrics mixed-depth handling with hand-written per-level partial unique indexes, cost_rules resolution order, SKU-vs-variant identity) — double-count protection on ad_metrics verified by a rolled-back duplicate insert. `daily_metrics.dimension_ref` is NOT NULL (`''` = overall row) because NULLs are distinct in a Postgres unique index and Prisma can't upsert on a nullable compound key member. Idempotent seed (`npm run db:seed`): business, 7 roles, admin user, 5 data-source rows. |
| 4 | Dashboard shell | DONE — authenticated shell (sidebar nav per the approved structure with collapsible groups, sticky header, mobile drawer, account menu with sign-out); global date-range + comparison filters with URL-held state that persists across screens and shows the exact resolved dates (fiscal year starts April, per the business setting); Overview with first-run setup checklist and 14 KPI tiles; a reusable `ModuleEmptyState` ("needs X / will show Y / upload Z") and a catch-all route so every nav screen has an honest empty state until it is built. Theme tokens from the data-viz reference palette (dark mode selected, not inverted; light-mode muted text darkened to pass 4.5:1). Pure logic is unit-tested (39 tests: date ranges, comparisons, formatting, deltas, filter links). Verified in-browser: desktop, mobile drawer, light/dark, filters, redirects, 404, sign-out. KPI tiles show no value (never a placeholder number) until the metrics engine (M11) exists; the data-present tile states were checked once with a temporary, clearly-labelled demo page that was deleted. |
| 5 | Import Center UI (generic) | NOT STARTED — next |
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
  `docker-compose.yml` is kept in the repo as a working alternative for whenever WSL2 exists.
- A native PostgreSQL 18 service already exists on this machine (port 5432) but its `postgres`
  password isn't known and wasn't shared, so it is deliberately left untouched. The project
  instead runs its **own isolated cluster** (port 5433, data under
  `%LOCALAPPDATA%\d2c-growth\postgres\data`) created from the installed binaries by
  `scripts/local-db.mjs` (`npm run db:start|db:stop|db:status`). It does not auto-start after a
  reboot.

### Dependency advisories (reviewed 2026-10-12)

- Next.js was bumped 16.3.5 → 16.3.8 (patch, same minor) to clear seven advisories including a
  critical RCE in `next/og` (unused here). 0 critical remain.
- 11 "high" advisories remain, all transitive and none reachable by this app at runtime: ESLint's
  glob matching (`braces`/`micromatch`/`fast-glob`), the Prisma CLI's unused MySQL driver and
  `deepmerge-ts`, PostCSS's `source-map-js`, and `sharp` (SVG rendering in `next/image`, which
  isn't used). Revisit when upstream ships fixes; don't `npm audit fix --force` — it would
  downgrade Prisma to 6.x.

## Suggested commit/milestone sequence (once implementation starts)

`init-project` → `database-foundation` → `import-engine` → `shopify-import` →
`marketing-import` → `shipping-import` → `payment-import` → `inventory-import` →
`analytics-engine` → `executive-dashboard` → `marketing-dashboard` → `operations-dashboard` →
`profitability-dashboard` → `alerts` → `reports` → `phase-2-connector-framework`

Each is a scoped, reviewable commit — not a single giant change.
