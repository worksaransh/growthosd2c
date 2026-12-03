# AUDIT: is the SaaS fully built?

Audited 2026-11-18 at commit `029a781` (plus nothing uncommitted). Read-only: no source, config, migration or dependency was changed; this file is the only file created.

**Scope note that changes how to read the numbers.** The brief describes a multi-tenant, public SaaS: pixel, server-side tracking, attribution, AI optimizer, billing. What exists is an internal business-intelligence app for two brands (Parker and Crayola) of one business, run from one Windows computer, fed by Shopify and Meta APIs and by uploaded Prozo, PayU and Google files. Measured against the brief it is far from complete. Measured against what it set out to be, most of its own scope is built and tested. Both views are given below.

## 1. Summary

**Overall completion against the brief: about 35%.** Method: 45 requirement items (areas A to G below). Each gets one status. Score = (Built + 0.5 × Partial) ÷ (all items minus Unverifiable) = (5 + 0.5 × 21) ÷ 44 = 35.2%. Stub and Missing score zero. Weighting every item equally flatters the result slightly, because the missing items (pixel, attribution, billing, compliance) are the largest pieces of work.

| Status | Count |
|---|---|
| Built | 5 |
| Partial | 21 |
| Stub | 1 |
| Missing | 17 |
| Unverifiable | 1 |
| **Total** | **45** |

**The 5 biggest risks**

1. **There is no tracking or attribution layer at all** (no pixel, no event endpoint, no server-side events, no attribution models). Three of the brief's four headline products depend on it. `grep` for webhook, fbclid, gclid, conversions API, first/last click finds nothing in `lib/`, `app/`, `features/`, `scripts/`.
2. **Personal data has no lifecycle.** Customer email, phone, name and address are stored (`prisma/schema.prisma:429-446`, order fields) with no consent capture, no per-person export or erasure, no retention rule, no breach process, and uploaded raw order files stay on disk in `uploads/`. This is the DPDP exposure.
3. **Nothing is built for running it as a service**: no billing, no GST invoices, no platform admin, no hosting or infrastructure code, no monitoring beyond logs. The CI workflow (`.github/workflows/ci.yml`) has never run (no remote).
4. **Parcels are not tied to orders** for Parker: 0 of 1,320 Prozo parcels match a Shopify order, so order-level RTO, "revenue after delivery" and score validation are approximate. (Measured against the live database with a read-only query on 2026-11-17.)
5. **The live platform connectors have never met a real platform.** Shopify (Crayola) has run against a real store; Meta has only run against a test double (`lib/connections/meta.test.ts`, `fake-http.ts`) because no token has been entered; Google Ads is keys-only.

## 2. Architecture

- **One Next.js 16.4.6 app** (React 19, TypeScript, Tailwind 4) with server actions for writes and 13 route handlers (`app/api/**/route.ts`: auth, health, imports ×7, export, reports, samples). Sign-in gate in `proxy.ts`; every route handler calls `apiUser()` (`lib/imports/api.ts`) except `/api/health` (open by design) and `/api/auth`.
- **PostgreSQL via Prisma 7** (`prisma/schema.prisma`, 17 migrations in `prisma/migrations/`). One database, one schema, rows scoped by `businessId` (a brand is a "business"). No warehouse or analytics store.
- **A background worker** (`scripts/worker.ts`) started by the launcher (`scripts/app.mjs`): timers for the import queue, API syncs (`syncTick`, `lib/connections/runner.ts`), alert checks, and a daily verified backup (`lib/backup/run.ts`). No queue server, no dead-letter store; "stuck" syncs are recovered by `recoverStuckSyncs`.
- **Data in:** Shopify (orders, products, stock) and Meta (campaign spend) by API (`lib/connections/shopify.ts`, `meta.ts`); Prozo, PayU, Google Ads, Shopify exports by file, through one import pipeline (`lib/imports/`: raw rows → validate → dedupe → normalize → ledger with exact rollback; 13 importers in `lib/imports/definitions/`).
- **Metrics** are SQL in `lib/metrics/*.ts`, assembled for screens in `lib/dashboard/*.ts`, with a status label per figure (`lib/data-status.ts`).
- **Access:** NextAuth v5 beta (JWT sessions), bcrypt passwords, TOTP two-step with recovery codes, account lockout, roles per brand, brand switcher (`lib/access/`).
- **Hosting:** none. It runs on one Windows computer under a launcher (`npm run app`). `docker-compose.yml` starts only a development Postgres.
- **Screens:** 55 (`lib/nav.ts`), none marked "soon".
- **Env vars read** by code: `AUTH_SECRET`, `DATABASE_URL`, `UPLOAD_DIR`, `MAX_UPLOAD_MB`, `SEED_ADMIN_EMAIL`, `PG_BIN`, `D2C_BACKUP*`, `D2C_ALLOW_LOCAL_CONNECTORS`, `D2C_META_BASE`, `D2C_PARENT_PID`, `D2C_PGDATA`, `D2C_STATE_DIR`, `LOCALAPPDATA`. `.env.example` lists the first five; the `D2C_*` and `PG_BIN` ones are launcher or test settings that are not documented there.

## 3. Requirements matrix

### A. Product scope and MVP

| Requirement | Status | Evidence | Gap and what is needed |
|---|---|---|---|
| A1 Unified dashboard: revenue, ad spend, ROAS, CAC, blended ROAS, profit | **Built** | Overview `app/(app)/page.tsx`; `lib/metrics/sales.ts`, `marketing-kpis.ts` (MER, CAC, ROAS), `profit-statement.ts`; Monthly P&L `lib/metrics/monthly-pnl.ts`. 1,014 unit tests pass | Google spend arrives only by uploaded file; "blended ROAS" is called MER |
| A2 Profit with COD and RTO losses; revenue only after delivery or return window | **Partial** | RTO revenue taken out and RTO and COD costs counted: `lib/metrics/profit-statement.ts:130-135, 194`; `profitability.db.test.ts` | No return window concept; an order is revenue until a parcel is seen to come back; parcels are not linked to orders for Parker (0 of 1,320), so the adjustment is by parcel counts, not by order; the profit statement says so when no shipments are imported |
| A3 INR primary; other currencies | **Partial** | Money formatted in rupees (`lib/format.ts`); files in another currency are refused: `lib/imports/values.ts:22-30` | Other currencies are refused, not converted; no billing currency (no billing) |
| A4 Onboarding: connect Shopify, Meta, Google and see data | **Partial** | `app/(app)/settings/connections`, `lib/connections/catalog.ts` (per-platform steps), `features/overview/SetupChecklist.tsx`; `docs/your-steps.md` | Keys are pasted by hand, no OAuth install flow. Meta needs about 6 manual steps in Meta's admin; Google Ads is keys-only and needs Cloud-project API access (may take days). Not self-serve |
| A5 Multi-tenant: brands, users, roles, agency access | **Built** | `lib/access/brand.ts`, `current-user.ts:46-100` (roles are per brand), `lib/dashboard/all-brands.ts`; `brands.db.test.ts`, `all-brands.db.test.ts` (a hidden brand's order never shows) | No agency account type above brands; no self-serve workspace creation (an Owner adds brands) |

### B. Integrations and API access

| Requirement | Status | Evidence | Gap and what is needed |
|---|---|---|---|
| B1 Shopify | **Partial** | Connector `lib/connections/shopify.ts` (client-credentials grant, 24 h token renewed by itself, incremental orders cursor); keys sealed AES-256-GCM `lib/connections/vault.ts:1-27`; retries with backoff and Retry-After `lib/connections/http.ts:14-40`; idempotent via import ledger; 371-line `shopify.test.ts` | **No webhooks** (none registered, no HMAC verification, no `app/uninstalled`, no privacy webhooks); no OAuth install; polling every 30 minutes; scopes are read-only (`read_orders`, `read_products`, `read_inventory`, `read_locations`), not over-broad; orders older than 60 days need `read_all_orders` |
| B2 Meta Marketing API | **Partial** | `lib/connections/meta.ts`, `meta.test.ts` (131 lines) against a test double; token sealed; re-reads the last days because Meta restates | Never run against real Meta (no token entered: **Unverifiable** live); token pasted, not OAuth; no long-lived token refresh (a system-user token that never expires is assumed); ad-set and ad levels are importable by file only |
| B3 Meta Conversions API | **Missing** | No code | Needs a server-side event pipeline (see C) |
| B4 Google Ads API | **Stub** | Card saves keys sealed (`catalog.ts` `google_ads`, `syncs: false`); file importer `lib/imports/definitions/ads.ts:573` | No API client; no API version pinned; needs Cloud-project API access and OAuth. Steps now in `docs/google-ads-setup.md` |
| B5 GA4 | **Missing** | No code | |
| B6 Email and WhatsApp (Klaviyo, WhatsApp Business) | **Missing** | No code; WhatsApp appears only as a cost line (`lib/costs/monthly-lines.ts`) | |
| B7 Shipping, COD, payments source | **Partial** | File importers: Prozo shipments, NDR, stock; PayU transactions, refunds, settlements (`lib/imports/definitions/`); GoKwik COD read from order tags (`shopify-orders.ts` `paymentFromCheckout`); GoKwik card stores keys only | No API reads for Prozo, PayU, GoKwik, Shiprocket or Razorpay; column names for Prozo, PayU, Meta, Google files were never confirmed on real exports except Prozo (found and fixed 3 defects) |
| B8 Marketplaces | **Missing** | No code | |

### C. Tracking and attribution

| Requirement | Status | Evidence | Gap and what is needed |
|---|---|---|---|
| C1 First-party pixel | **Missing** | No snippet, no Shopify Web Pixel | Needs a public HTTPS address first |
| C2 Event ingestion endpoint | **Missing** | The only unauthenticated route is `/api/health` | |
| C3 Server-side events, event IDs, hashed identifiers | **Missing** | No hashing of email or phone for platforms | |
| C4 Identity resolution | **Partial** | Orders are linked to customers by email or phone (`lib/imports/definitions/shopify-orders.ts` `customerKeyOf`, `linkPhoneOnlyOrders`); phone-only buyers are handled | Order-level only: there are no sessions, so nothing links a visit to an order |
| C5 Attribution models (first, last, linear, position, data-driven) | **Missing** | `app/(app)/marketing/attribution/page.tsx` shows platform claims against Shopify revenue, not models | |
| C6 Lookback windows; comparison with platform numbers | **Partial** | The Attribution screen compares what Meta and Google claim with Shopify's revenue and shows the gap (`page.tsx:54-55`) | No lookback windows or configuration, because there is no attribution |
| C7 Call tracking, WhatsApp referral, CRM or offline matching | **Missing** | No code | |
| C8 Reconciliation against Shopify revenue | **Built** | `lib/reconciliation/source-check.ts` (compares the dashboard with Shopify's own report), `lib/metrics/reconciliation.ts` (orders against parcels and payments); `source-check.db.test.ts`, `reconciliation.db.test.ts` | Needs a person to type in Shopify's report totals; Parker's check not yet recorded |

### D. AI and optimization

| Requirement | Status | Evidence | Gap and what is needed |
|---|---|---|---|
| D1 AI assistant | **Missing** | No LLM client in `package.json` or code | |
| D2 Recommendations | **Partial** | Alert rules on real figures (`lib/alerts/rules.ts`), stock cover and forecast (`lib/inventory/analysis.ts`), RTO risk score (`lib/metrics/rto-risk.ts`) | No creative fatigue, ad-set waste or budget imbalance logic |
| D3 Autonomous actions on ad accounts | **Missing** | No code writes to any ad platform. Connectors are read-only | Safe by absence. If built, needs approval, caps and an audit trail first |
| D4 Evaluation of recommendations | **Partial** | RTO risk is back-tested on unseen parcels (`rto-risk.ts` `backtest`; Parker lift 2.8×); alerts are logged with open and close times | Nothing records what was recommended and what then happened |

### E. Technical architecture and non-functional

| Requirement | Status | Evidence | Gap and what is needed |
|---|---|---|---|
| E1 Frontend | **Built** | 55 screens from `lib/nav.ts`, none "soon"; empty states `features/modules/ModuleEmptyState.tsx`; sample data is labelled (`SampleBanner`) and never mixed silently; no hard-coded figures found | No browser end-to-end tests in the repository |
| E2 Backend | **Built** | Server actions check the caller again (`requireUser`) and the service checks permission; routes use `apiUser()` and `assertSameOrigin` (`lib/imports/api.ts:42`); inputs validated in `lib/*/validate*.ts`, `lib/costs/monthly.ts` | No API versioning or public API |
| E3 Data layer and freshness | **Partial** | 17 migrations; indexes on `businessId` plus date; Shopify read every 30 min, Meta every 60 (`catalog.ts` `DEFAULT_INTERVAL_MINUTES`) | One transactional database, no warehouse; 61 raw SQL queries with no query-time limits; Parker's orders are 11 days old (a file import not repeated) |
| E4 Background jobs | **Partial** | `scripts/worker.ts` timers; `recoverStuckSyncs`; backups | No queue, no dead-letter store, no worker health beyond logs; the worker stops when the computer sleeps |
| E5 Performance and availability | **Missing** | No load tests, no SLO, no pixel endpoint | Nothing measures latency or uptime; runs on one computer |
| E6 Observability | **Partial** | `/api/health`; Data health panel; alerts on stale data; Backups screen; activity log | No error tracking, metrics, tracing or paging; logs go to a terminal |
| E7 Hosting, IaC, CI/CD, backups | **Partial** | Verified backups, restore tool and guide (`lib/backup/`, `docs/backup-restore.md`); CI file written | CI has never run (no remote); no IaC; no environments; backups sit on the same disk, unencrypted; no India-region hosting because nothing is hosted |
| E8 Tests | **Partial** | `npx vitest run`: 73 files, 1,014 tests passed. `eslint`: clean. `tsc --noEmit`: clean. Database tests (sandbox Postgres): 299 + 298 + 62 passed, one worker crash, see section 4 | No end-to-end tests; no coverage tool configured; Meta has never run against a real platform |

### F. Security, privacy and compliance

| Requirement | Status | Evidence | Gap and what is needed |
|---|---|---|---|
| F1 Tenant isolation | **Partial** | Every dashboard loader takes `user.businessId`; cross-brand tests in 10 `*.db.test.ts` files (brands, team, alerts, connections, costs, profitability, reconciliation, source-check, rto-risk, all-brands); All brands re-resolves permissions per brand (`all-brands.ts`) | No database-level enforcement (no row-level security); I read a sample of the 61 raw queries, not all; isolation rests on convention plus tests |
| F2 Authentication and authorization | **Partial** | bcrypt; TOTP and recovery codes (`lib/access/totp.ts`); lockout after 5 wrong attempts for 15 minutes (`lib/access/lockout.ts:5-6`); sessions 7 days idle, 30 absolute (`session-policy.ts:10-12`); session version bump on security changes; same-origin check on uploads | API calls limited to 300 a minute per user (`lib/rate-limit.ts`, in memory); no IP limit; no password-strength or breach check found; MFA not enforced unless the brand requires it |
| F3 Encryption, secrets, dependencies | **Partial** | Platform keys sealed AES-256-GCM with a purpose-bound key from `AUTH_SECRET` (`vault.ts`); `.env` is git-ignored; no committed secret found (one scan hit is generated Prisma code). `npm audit --omit=dev`: **0 vulnerabilities**. Full `npm audit`: 18 (7 moderate, 11 high), all in the test toolchain (vite via vitest) | HTTP on localhost, no TLS; database, uploads and backups unencrypted at rest; `docker-compose.yml:7` has a development password (dev only) |
| F4 Consent and notice | **Missing** | No pixel, no consent capture | |
| F5 Data subject rights: export and erasure | **Partial** | `lib/privacy/customer.ts` + `npm run privacy -- export|erase <brand-id> <email-or-phone>`; tested in `customer.db.test.ts` (other brands untouched, order money kept) | Command-line only, no screen; uploaded files on disk are not deleted; no retention rule |
| F6 Retention, one-year logs, breach path | **Partial** | Activity log kept (`lib/audit.ts`, Settings, Activity log); backup retention 7 daily, 4 weekly, 6 monthly (`lib/backup/policy.ts:9`) | No retention policy for personal data or logs; no breach detection or notification procedure |
| F7 Processor agreement, privacy policy, DPA | **Missing** | Only `docs/security.md` | |
| F8 Platform data-use terms | **Unverifiable** | Read-only API use, no ad-platform writes | Needs a reading of Shopify's protected-customer-data rules and Meta and Google terms if it ever becomes a public app |
| F9 Logging without personal data or secrets | **Partial** | `scrub()` removes keys from platform errors (`vault.ts:24-27`) | The activity log stores account emails in its payload; no automated PII check on logs |

### G. Billing and business operations

| Requirement | Status | Evidence | Gap and what is needed |
|---|---|---|---|
| G1 INR subscription billing, plans, metering, trials | **Missing** | No code | |
| G2 GST invoices, payment gateway webhooks | **Missing** | No code | |
| G3 Admin panel, support tooling, status | **Partial** | Brand-level admin (Settings: users, roles, brands, connections, backups, activity log); `/api/health` | No platform-level admin, support tools or status page |

## 4. Test and build results

| Command | Result |
|---|---|
| `npx eslint` | Clean, exit 0 |
| `npx tsc --noEmit` | Clean |
| `npx vitest run` | **73 files, 1,014 tests passed**, 0 failed |
| Database tests (`vitest.db.config.mts`, a separate sandbox Postgres, three groups) | **3 groups: 359 + 298 + 62 tests passed, 0 test failures.** In group 1 (access, costs, export, imports, connections, reconciliation, backup) one worker process crashed on Windows (exit code 3221226505) while running `lib/imports/definitions/prozo-shipments.db.test.ts`, so 9 of that group's 308 tests did not run (299 passed). Re-running that file alone: 14 of 14 passed. The crash is in the test runner's process, not an assertion; it did not reproduce |
| `npm audit --omit=dev` | 0 vulnerabilities |
| `npm audit` (all) | 18 (7 moderate, 11 high), all in dev tooling (vite, picomatch, tinyglobby via vitest) |
| `next build` | **Not run by me**: it rewrites `.next`, which the live app serves from. The launcher rebuilt the app during this session (`npm run app` printed "Compiled successfully", TypeScript finished) on 2026-11-17 and 2026-11-18 |
| Coverage | No coverage tool configured |
| Dead code | No tool run (none installed); not assessed |

`grep` for `TODO|FIXME|HACK|XXX` in `lib/ app/ features/ components/ scripts/ prisma/`: **none**. Files containing "mock", "fake", "placeholder" or "dummy" outside tests are form placeholder attributes and the test-double hook `D2C_ALLOW_LOCAL_CONNECTORS` (refused in production by `lib/connections/connectors.ts`), not stubbed features.

## 5. Security and compliance findings

| Severity | Location | Impact | Suggested fix |
|---|---|---|---|
| **High** (for a service) | `prisma/schema.prisma:429-446` customers; `uploads/` raw files | Personal data with no consent, retention, export or erasure | Retention rule; per-person erasure and export; delete uploaded raw files after load (keep row ledger); consent and notice if a pixel is ever added |
| **Medium** | `uploads/`, database, `uploads/backups/` | Unencrypted at rest on one disk; a stolen disk or copy exposes orders | Disk encryption, encrypted off-machine backups |
| **Medium** | `app/api/imports/route.ts` and other routes | No rate limit on upload or API calls beyond account lockout | Per-account and per-IP limits |
| **Medium** | `next.config.ts:12` | CSP names only frame-ancestors, base-uri, form-action, object-src; no script-src (documented as needing nonces) | Add nonce-based script-src |
| **Medium** | No webhook layer | Shopify mandatory privacy webhooks would be required to list as a public app | Build with the webhook layer |
| **Low** | `docker-compose.yml:7` | Dev database password committed (development only) | Read from the environment |
| **Low** | Audit log payloads | Contain account emails | Keep, but include in retention policy |
| **Low** | Dev tooling | 18 audit findings in vite/vitest chain (not shipped) | Upgrade vitest when a fixed release exists |
| **Info** | `.env.example` | Does not list `D2C_*`, `PG_BIN` | Add the optional ones |

No hard-coded key, token or password was found in source.

## 6. Blockers to launch (as a service for other customers)

1. Decide the product: internal tool or SaaS. Everything below only matters if it is a service.
2. Hosting with TLS, an always-on worker, off-machine encrypted backups, monitoring and a CI that has run.
3. Personal-data lifecycle: consent, retention, export, erasure, breach procedure, privacy policy and DPA.
4. A webhook layer (Shopify orders, refunds, uninstall, privacy; GoKwik) with HMAC verification.
5. Billing, GST invoices and a platform admin.
6. Tenant isolation enforced in the database, and rate limiting.
7. Tracking and attribution (pixel, endpoint, server-side events, models), which is the largest piece.
8. Run Meta and Google connectors against real accounts.

## 7. Prioritized backlog

**Must-have for the internal tool's MVP**
- Parker connected by API, so parcels tie to orders by tracking number (M).
- Re-import Parker orders and Prozo shipments with the fixed mappings; record the Parker source check (S, by the user).
- Enter the Meta token and run the Meta sync against the real account (S, by the user).
- Run CI on a remote (S).

**Should-have**
- Google Ads API read (M, after Google API access) · GoKwik API read (M, after documentation) · PayU and Prozo API reads (M each).
- Creative analytics (M, needs ad-level Meta data) · encrypted off-machine backup (S).
- Overview Customize and trend lines (S).

**Later (only if it becomes a service)**
- Hosting and observability (M) · personal-data lifecycle (L) · webhooks (M) · billing and GST invoices (L) · pixel, server-side events and attribution (L) · AI question box (L, needs an API key) · conversion sync to Meta and Google (M) · ad automation with approval and caps (L).

## 8. Unverifiable items

| Item | What is needed to check it |
|---|---|
| Meta sync against a real account | An `ads_read` system-user token and ad account number |
| Google Ads | Google Cloud project API access, OAuth client, refresh token |
| GoKwik, Prozo, PayU APIs | Each company's API documentation and credentials |
| Column names of real Meta, Google and PayU exports | One real export of each |
| Parker's source check | Shopify Analytics report totals for Parker, or Parker connected |
| Platform terms compliance (F8) | Legal reading of Shopify, Meta and Google data-use terms for the intended use |
| Query performance at scale | A realistic data volume; the largest real brand has about 1,230 orders and 1,320 parcels |
| Tenant isolation of every raw SQL query | A full line-by-line read of the 61 raw queries |

## Claims in the docs that are out of date

- `README.md` and `docs/project-summary.md` describe screens and importers; counts were updated this session (55 screens, 13 importers) but the README's feature paragraphs predate Monthly P&L, All brands, RTO risk and cohorts.
- `docs/roadmap.md` row 20 still says real-file confirmation of Meta and Google column names is "still to do", which is true, and lists no entry for the 2026-11-17 work (it is in `docs/changelog.md`).
- The sign-in screen says "Phase 1, built from uploaded exports" (`features/auth/AuthShell.tsx:74`), which no longer describes the app.
