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
| 5 | Import Center (generic engine + UI) | DONE — **engine** (`lib/imports/`): CSV/TSV (streamed; encoding and delimiter sniffed, preamble rows above the header skipped) and XLSX (sheet picker) parsing; column type inference; name-and-type based column mapping with confidence; per-row validation (required, number, date with day/month-order handling, negatives), in-file duplicate detection, totals-row skipping; every row kept in `raw_records` with its verdict; re-uploading the same file or overlapping dates is flagged; saved mappings are re-applied by header fingerprint (versioned). A generic `ImportDefinition` (fields, row key, normalizer, rollback) is all a source importer has to supply. **Pipeline**: `uploaded → queued → validating → ready → queued → importing → complete` (+ failed / cancelled / rolled back), run by a separate DB-polling **worker** (`scripts/worker.ts`, `FOR UPDATE SKIP LOCKED`, interrupted jobs re-queued on restart); validation stops at "ready" for the user to confirm; imports load in chunks and roll back by Import ID. **UI**: Import Center wizard (source → upload with progress → column check → review → import) with resume of unfinished imports, rejected-rows CSV download, and Import History with rollback. **API** (`app/api/imports`): authenticated, same-origin-checked, files streamed to disk (size cap, extension whitelist, content sniff). `npm run dev` now starts the database check, worker and web app together. **No source importer exists yet**, so for now every upload stops at the raw layer and the UI says so ("No importer for this report yet"); nothing reaches a dashboard until M6–10. Verified: 138 unit tests; an end-to-end HTTP smoke test (upload → validate → import → rollback); in-browser on desktop, mobile, light and dark, including an XLSX with two sheets and a title preamble, the upload error paths, and a throwaway importer definition used to exercise the mapping screens (removed afterwards). |
| 6 | Shopify importer — **orders** report | DONE, against Shopify's standard "Export orders" columns (not yet a real file from this store, so the first real export still needs checking: see requirements.md). Maps the standard headers automatically (including aliases such as Shipping Province Name, Lineitem sku), reads Shopify's timestamps with their offset, groups line-item rows into orders (one `orders` row, its `order_items`, a customer by email then phone), and applies the Import Center's skip-existing / update-existing choice per order. Every row loaded is written to an **import ledger** (`import_effects`: the rows created, and the before-image of rows changed), so a rollback puts everything back exactly, including orders an update had changed. Migration `order_details_and_ledger`. Verified by DB-backed tests (`npm run test:db`, which has its own `_test` database) and in a browser: a 2,609-row file imports with no manual mapping, and rolling it back leaves nothing. **Not built:** Shopify Products / Customers / Inventory reports (cost per item for COGS comes with Products). |
| 7–10 | Meta / Google / Prozo / PayU importers | NOT STARTED — written against standard export formats, to be confirmed against real files |
| 11 | Unified analytics / metrics engine | **STARTED** — the sales metrics are live (`lib/metrics/`): gross, discounts, cancellations, refunds, net revenue, orders, AOV, units, UPT, COD share, cancellation rate, new / returning / repeat customers, by day, payment type, state and product, each checked against figures worked out independently of the code (see [metric-definitions.md](./metric-definitions.md)). Computed live in SQL from the order rows; no `daily_metrics` rollup yet (add one only if a screen gets slow). Marketing formulas (ROAS, MER, CAC, cost per purchase, CTR, CPC, CPM) exist as tested pure functions waiting for ad data. |
| 12 | Revenue, Orders, Customers and Products screens; the Overview's sales tiles | DONE — each shows KPI tiles with the change against the comparison period and a label for how far to trust each figure, charts, and tables; says when a period is only partly covered by imported orders; and has an **Import** button (for the sources the person's role may import) and an **Export** menu. A period named by hand shows the comparison dates on the tiles. Verified in a browser against the independent figures, including a phone-width layout and the Analyst role (can export, can't import). |
| 12b | Exports | DONE — every data screen's Export menu gives CSV and Excel (`/api/export/[dataset]`, checked against the person's role, audit-logged). One definition builds both: the CSV carries a totals row (percentages as percentage points, formula-looking text defused), the Excel workbook has live formulas (totals, net revenue = gross − discounts − …, AOV) plus an "About this export" sheet with the period, the definitions and a sample-data warning. The same formulas are evaluated to write the CSV's totals row, and the tests recalculate the workbook's formulas and check they give those same numbers. |
| 12c | Sample files | DONE — Import Center → upload step offers "Download a sample file" (`/api/samples/[id]`): about 1,600 made-up orders in Shopify's export format, named `SAMPLE-…`, so every screen and export labels what they show as sample data until the import is rolled back. |
| 13–16 | Marketing / Operations / Profitability / Inventory dashboards | NOT STARTED — wait on the Meta, Google, Prozo and PayU importers and on cost rules |
| 17 | Alerts | NOT STARTED |
| 18 | Reports | NOT STARTED |
| 19 | Data Quality + Reconciliation screens | NOT STARTED |
| 20 | Testing pass | NOT STARTED |
| 21 | Team accounts and roles (added later, not in the original plan) | DONE — **Settings → Access overview / Users / Roles**, for Owner and Admin. Create accounts (temporary password shown once, new password forced at first sign-in), change roles, disable or enable, reset passwords, and create custom roles from 19 permissions; seven built-in roles (Owner, Admin, Marketing, Operations, Warehouse, Finance, Analyst) live in `lib/access/permissions.ts`. Enforced on the server for every screen (`lib/access/routes.ts`, one table; an unlisted screen is admin-only), every Server Action and every import route, with imports granted per source. Account status and roles are read from the database on each request, so disabling or changing a role bites immediately, and a password change ends older sessions (`users.session_version`). Guard rails: only an Owner can give, remove or act on Owner (and only once the holder has chosen their own password); always one active Owner and one account manager, even when two people act at once (per-business lock); no self-disable. Turning an account off ends its sessions for good. Changes go to the audit log and the activity feed. 73 new unit tests; verified in a browser with several accounts (forced password change, per-role navigation, denied screens and API calls, disable and reset ending live sessions, custom role create/edit/delete rules) and against the database, including concurrent changes. An independent code review found nothing critical; what it did find (the concurrency gap, sessions surviving a disable, Owner on a temporary password, a duplicate-file hint crossing sources) is fixed. The sign-in page was redesigned and links to a Forgot password screen (how a reset works with no email service) and shows authenticator sign-in as coming soon. **Not built:** sign-in lockout, two-factor sign-in with an authenticator app, emailed reset links, emailed temporary passwords. **For later milestones:** M12–16 screens must keep a rule in `lib/access/routes.ts`, and M18 Reports must only include what the requester's role can already see. |
| 22 | Two-step sign-in ("dynamic password") and sign-in throttling (added later, not in the original plan) | DONE — an authenticator app (any TOTP app) as a second step after the password: QR-code setup confirmed with a code, ten one-time recovery codes (hashed), a code step on the sign-in page (`features/auth/LoginForm.tsx`), `/account/two-step` to manage it (turning it off or replacing codes asks for the password and a current code). RFC 6238 (SHA-1, 6 digits, 30 s, ±1 step; checked against the RFC's test vectors), used-code replay refusal, secrets encrypted with AES-256-GCM keyed from `AUTH_SECRET`. Five wrong tries in a row pause an account for 15 minutes (then one try per pause); a wrong password, an unknown account and a paused one look the same on the form. Owners can require it for everyone (people without it are sent to set it up; the import API refuses them until they do) and Owners/Admins can reset it for a lost phone (ends that person's sessions) or unlock a paused account. Sign-in errors now say when the problem is the database rather than the password. `npm run db:start` now starts Postgres with no console window to close. Migration `two_step`; 46 new unit tests (the decision logic is a pure function) and browser runs with real codes: setup, wrong/right/replayed code, recovery code once, pause, unlock, reset ending a session, require-for-everyone redirect and API 403, turning off, and the activity feed. **Not built:** SMS/email codes and emailed reset links (they need a sender configured). |

### Environment notes (local dev machine)

- Docker Desktop is installed but its engine can't start: this machine doesn't have WSL2
  installed, and enabling it requires a restart. Not done without the user's explicit go-ahead.
  `docker-compose.yml` is kept in the repo as a working alternative for whenever WSL2 exists.
- A native PostgreSQL 18 service already exists on this machine (port 5432) but its `postgres`
  password isn't known and wasn't shared, so it is deliberately left untouched. The project
  instead runs its **own isolated cluster** (port 5433, data under
  `%LOCALAPPDATA%\d2c-growth\postgres\data`) created from the installed binaries by
  `scripts/local-db.mjs` (`npm run db:start|db:stop|db:status`). It does not auto-start after a
  reboot, but `npm run dev` starts it if it isn't running.
- The import worker is a separate process. On Windows, stopping a worker started through `npx` can
  leave its `node` child running, so `npm run dev` launches the worker directly and takes the whole
  process tree down on Ctrl+C.

### Dependency advisories (reviewed 2026-10-31)

- Next.js is on 16.4.3: a critical RCE advisory was published against 16.3.x with no backport, so
  the minor was bumped (`eslint-config-next` with it). Prisma, `@prisma/client` and
  `@prisma/adapter-pg` are pinned to the same version (7.10.1) because the CLI and client must match.
- `npm audit` reports 0 critical and 0 high. 16 moderate remain, all inside the ESLint toolchain
  (dev-only, not shipped or run in production). Don't `npm audit fix --force`: it would downgrade
  Prisma and ESLint.
- Spreadsheet reading uses `read-excel-file` (not `exceljs`, which pulled in eight moderate advisories).

## Suggested commit/milestone sequence (once implementation starts)

`init-project` → `database-foundation` → `import-engine` → `shopify-import` →
`marketing-import` → `shipping-import` → `payment-import` → `inventory-import` →
`analytics-engine` → `executive-dashboard` → `marketing-dashboard` → `operations-dashboard` →
`profitability-dashboard` → `alerts` → `reports` → `phase-2-connector-framework`

Each is a scoped, reviewable commit — not a single giant change.
