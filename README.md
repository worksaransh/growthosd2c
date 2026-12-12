# D2C Growth Command Center

A self-hosted business-intelligence app for D2C brands: Shopify, ad platforms, website analytics, shipping and payments in one place, with every figure labelled by how
trustworthy it is. Built for Indian D2C (rupees, COD and RTO, Prozo, Proship, PayU, GoKwik) and currently run for two brands on one computer.

![How the app fits together](docs/images/architecture.svg)

## What it does

- **Sales, marketing, profit, operations, payments and stock** dashboards, with a Monthly P&L, cohorts, RTO risk, and an **All brands** view. Every figure carries a data-status label.
- **Reads platforms by itself:** Shopify (orders, product costs, stock, tracking numbers, how each buyer arrived), Meta Ads, Google Analytics 4 and Microsoft Clarity on a schedule. Prozo, Proship, PayU and Google Ads come in as files.
- **Parcels tied to orders:** a courier parcel is linked to its Shopify order by tracking number (AWB), because Prozo's own order reference is not the Shopify order.

  ![Tying parcels to orders](docs/images/parcel-order-link.svg)

- **Warehouses and couriers compared:** your warehouse and each courier company side by side, with air versus surface read out of Prozo and Proship's service names.
- **Ask:** type a question about the brand you have open and get an answer from its own figures (Claude API, read-only lookups, only what your role may see).
- **Search anywhere:** Ctrl K jumps to any screen or sends a question to Ask.
- **Webhooks:** a protected address Prozo and Proship can call; each call is stored as received so a real payload can be read before anything is built on it.
- **Safe by design:** roles per brand, two-step sign-in, account lockout, an activity log, platform keys sealed with AES-256-GCM, per-customer export and erasure, and daily backups that are each proven to restore.

## Screens

Every screenshot below is a **demo brand loaded with the app's own made-up `SAMPLE-…` files** (about 1,600 orders, ad reports, parcels and payments for 3 Aug to 31 Oct 2026). No real business data is in this
repository. The amber "Sample data is loaded" bar on each screen is the app saying so; you can load the same files yourself (see [Importing data](#importing-data)) and see the same screens.

| | |
|---|---|
| ![Sign in](docs/images/screens/01-login.jpg) **Sign in.** Roles per brand; two-step sign-in is optional. | ![Overview](docs/images/screens/02-overview.jpg) **Overview.** "Needs attention today" and a freshness check on every source, then the sales, marketing and shipping tiles. |
| ![Revenue](docs/images/screens/03-revenue.jpg) **Revenue.** Gross to net, step by step, each line labelled *Actual*, *Calculated* or *Partial*. | ![Meta Ads](docs/images/screens/04-meta-ads.jpg) **Meta Ads.** Spend, clicks and the purchases Meta reports, with a note that Meta and Google can both claim the same order. |
| ![Channel performance](docs/images/screens/05-channel-performance.jpg) **Channel performance.** Every paid channel side by side: MER, CAC, cost per purchase and new customers. | ![Where it ships and fails](docs/images/screens/06-geography.jpg) **Where it ships & fails.** Orders, COD share, failed deliveries and returns by state; below it, the pincodes returning the most parcels. |
| ![Delivery promise](docs/images/screens/07-delivery-promise.jpg) **Delivery promise.** Share of parcels delivered within the promised days, by courier and zone, and which are late now. | ![COD cash](docs/images/screens/08-cod-cash.jpg) **COD cash.** Cash couriers have collected, how long the unpaid part has waited, and the oldest parcels to chase. |
| ![RTO risk](docs/images/screens/09-rto-risk.jpg) **RTO risk.** Which cash-on-delivery orders are most likely to come back, scored from your own parcels and tested on parcels the score had not seen. | ![Import Center](docs/images/screens/10-import-center.jpg) **Import Center.** Pick the source, upload, check the columns, review, import. Every import can be rolled back. |

There are more screens than these: new-customer nCAC and nROAS, WhatsApp and KwikEngage orders, coupons, abandoned carts, website traffic and conversion rate, site behavior (Clarity), returns and lost parcels,
inventory, profit and loss, alerts, reports and settings. The sidebar lists them all.

## How to use it

**Every day (about five minutes)**

1. **Open the app.** Double-click the desktop shortcut (or run `npm run app`) and go to `http://localhost:3000`. Sign in.
2. **Pick the brand and the dates** at the top left and in the header. Everything on the screen follows them. "All brands" adds the brands together.
3. **Read "Needs attention today" on the Overview.** It lists what is worth doing now: a source that stopped updating, parcels with failed deliveries still open, parcels past their promised days, COD cash that has waited
   over 15 days, the page with the most rage clicks, where in checkout carts are left. Each line links to the screen where you act on it.
4. **Check the freshness bar** ("Data up to ...") under the header. An orange date means that source is behind and the figures may miss the latest days. The screens also say so on the page itself.
5. **Trust the label.** *Actual* is read straight from a source, *Calculated* is worked out from actual figures with a formula shown under the screen, *Partial* means something is missing and the page says what.

**Which screen answers which question**

| You want to know | Go to |
|---|---|
| Are my ads paying back? | Marketing → Channel Performance, then New customers (nCAC, nROAS, repeat rate) |
| Which channel brings orders, and which converts? | Marketing → Order sources, and Website traffic (conversion rate by channel) |
| Do WhatsApp or KwikEngage messages bring orders? | Marketing → WhatsApp & KwikEngage |
| Where do buyers leave checkout? | Marketing → Abandoned carts, and Site behavior (dead and rage clicks) |
| Which coupons cost me, and do coded orders differ? | Marketing → Coupons |
| Why are parcels coming back? | Operations → RTO, RTO risk, NDR, and Where it ships & fails |
| Is a courier slow? | Operations → Delivery promise |
| Where is my COD cash? | Payments → COD Cash |
| What am I really making? | Profitability → Contribution Margin, P&L, Monthly P&L |
| Will I run out of stock? | Inventory → Stock Alerts and Forecast |
| Does this number match the source? | Data → Reconciliation and Data Quality |

**Getting data in**

- **Read by itself:** Settings → **Connections**. Add a key once for Shopify, Meta Ads, Google Analytics or Microsoft Clarity and the app reads it on a schedule. You paste keys yourself; the app seals them and never shows them again.
- **By file:** Data → **Import Center** for Prozo, Proship, PayU, Google Ads, GoKwik and anything else with an export. Pick the source, upload, check the columns, review, import. Undo any import from Import History.
- Both end up in the same tables, with the same checks, so a figure never depends on how it arrived.

**Asking and finding**

- **Ask** (sidebar) answers questions about the brand you have open, from its own figures, using read-only lookups (needs `ANTHROPIC_API_KEY` in `.env`). Starter questions are on the screen.
- **Ctrl K** jumps to any screen, or sends what you typed to Ask.
- **Export** on each screen gives CSV or Excel (with live formulas); **Reports** has ready-made workbooks.
- **Alerts** tells you when a figure crosses a threshold you set. Nothing is checked until you set one.

**Looking after it**

- Add people under Settings → Users and Roles; each person sees only what their role allows. Turn on two-step sign-in from the banner at the top.
- Backups are daily and each one is proven to restore ([docs/backup-restore.md](docs/backup-restore.md)). The activity log (Settings → Activity) records who did what.

## Status, honestly

Built and tested: the dashboards, imports with exact undo, brands and roles, backups, customer privacy tools, Ask, webhooks, parcel-order linking, and the newer screens (new-customer nCAC and nROAS,
messaging orders, returns and lost parcels, draft orders, geography, coupons, delivery promise, COD cash, conversion rate by channel). Running on real data for two brands: the Shopify connector (orders, drafts,
tracking numbers, how each buyer arrived) and the Microsoft Clarity connector; Meta and Google Ads, Prozo, PayU, GoKwik and Google Analytics come in as files. **Not connected live yet:** Meta Ads (needs a developer
app and a system-user token), Google Analytics (the service account is made; Google has not yet accepted it on the properties) and Google Ads. **Not built yet:** the tracking pixel, attribution models, billing,
and a custom report builder. Two figures are assumptions worth knowing: the promised delivery days per zone, and which Google Analytics channels match which order channels; both are written on their screens. See [docs/saas-roadmap.md](docs/saas-roadmap.md) for the full plan and [AUDIT.md](AUDIT.md) for the audit behind it.

## Stack

Next.js 16 (App Router, TypeScript) · PostgreSQL + Prisma 7 · Tailwind CSS · Auth.js · Anthropic API (Ask). The screenshots above use only made-up sample data;
a real brand's screens are never put in this repository.

## Where to read more

- [docs/saas-roadmap.md](docs/saas-roadmap.md): the full product plan: every item, what it needs and what done means.
- [docs/fulfilment-plan.md](docs/fulfilment-plan.md): the Prozo warehouse and Proship plan.
- [AUDIT.md](AUDIT.md): what is built against the brief, what is partial, what is missing, and the risks.

- [docs/project-summary.md](docs/project-summary.md): the whole project on one page: what is in it, what is built, what is pending and what is missing.
- [docs/connect-guide.md](docs/connect-guide.md): how to connect every app (Shopify, Meta, Google, Prozo, PayU): files for all, a key the app reads by itself for Shopify and Meta.
- [docs/your-steps.md](docs/your-steps.md): **every step that needs you, one click at a time** (connect Meta, record checks, fix the Parker data, backups, PayU, Google Ads, Prozo).
- [docs/backup-restore.md](docs/backup-restore.md): how backups work, how to know they work, how to restore.
- [docs/reconciliation-2026-11-14.md](docs/reconciliation-2026-11-14.md): the real data checked against its source: what matched, the defect found, what could not be checked.
- [docs/security.md](docs/security.md): sessions, keys and what is not yet protected. [docs/changelog.md](docs/changelog.md): what changed and when.
- [docs/plan-v2.md](docs/plan-v2.md): the plan for brands, the new look and the API connections. [docs/roadmap.md](docs/roadmap.md) has every milestone.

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

   **A fixed password you can read and change** (no hidden prompt): `npm run db:set-password -- --new you@example.com`
   makes a random password, saves it in `.env.admin` (git-ignored: never commit or share that file) and applies it. The
   password is never printed; open `.env.admin` to read it. To pick your own, edit the `ADMIN_PASSWORD` line (everything
   after the `=` is the password, so `#`, `$` and spaces are fine; at least 10 characters), save, and run
   `npm run db:set-password` again. That also lifts a sign-in pause and ends old sessions, and a password kept this way
   isn't followed by a forced change. It is plain text on this computer, so on a shared or hosted machine delete the
   file once you have signed in and change the password from the account menu.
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

## Run it anytime: desktop shortcut and "install as an app"

`npm run dev` is for working on the code. To simply *use* the app, with no terminal, make the shortcuts once:

```bash
npm run app:shortcuts
```

That puts **D2C Command Center** on the desktop (and in the Start menu, with a **Stop D2C Command Center** beside it). Double-click it and a
window shows each step, then the app opens in a window of its own (no tabs, no address bar). It starts only what isn't already running:

1. **The database**, if it is off.
2. **Database updates** that came with new code: a copy of the data is saved first (`uploads/backups/`), then they are applied. A failed
   copy stops everything before anything is changed.
3. **The app**, built the first time and again whenever the code has changed since (a minute or two; otherwise it starts in seconds), plus the
   **import worker**, both in the background with no window. It runs the finished build, which is quicker and steadier than `npm run dev`.

From a terminal: `npm run app` (the same), `npm run app:status` (what is running, and the log: `%LOCALAPPDATA%\d2c-growth\app\app.log`) and
`npm run app:stop` (stops the app and the database; add `-- --keep-db` to leave the database running). The app listens on this computer only
(`127.0.0.1`), on port 3000; set `D2C_PORT` to change that (an installed app is tied to its address, so it is not changed on its own).
If something else already uses the port, it says so and does nothing.

**If a development page reloads by itself over and over** (`npm run dev` only), stop it, delete the `.next/dev` folder (its cache; nothing else) and start it again.
It happens when that cache goes stale, for example after the database client was regenerated or a production build ran beside it.

**Install as an app (PWA).** In Chrome or Edge, account menu → *Install as an app* (or the sign-in page's link, or the browser's own menu:
Chrome → Cast, save and share → Install page as app; Edge → Apps → Install this site as an app) gives the Command Center its own icon on the
taskbar and Start menu. The installed app needs the program above to be running, so use the desktop shortcut first; if you open the installed
app while it is off it shows a plain "isn't running" page and opens by itself once the program starts. It keeps no pages or figures in the
browser (`public/sw.js` stores only that page and its icon), so nothing of the business is left behind by installing it or by signing out.
To have the program start by itself when you sign in to Windows (no window opens): `npm run app:shortcuts -- -Autostart on` (`off` undoes it;
`-Action remove` removes every shortcut). Nothing is added to Windows until you run these.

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
  the source importers. These exist: **Shopify → Orders** (the standard "Export orders" CSV, one row per
  line item); **Meta Ads → Campaign / Ad set / Ad performance** (Ads Manager export **with the Day
  breakdown**: a report whose rows each cover a date range is rejected, with instructions, because spend
  can't be spread across days without inventing it); **Google Ads → Campaign performance** (title lines and
  a totals row are skipped); **Prozo → Shipments** (one row per parcel, by AWB: courier, status, pickup, delivery and return dates, charges, cash on delivery and its remittance; the mapping step covers a report whose column names differ). **Shopify → Inventory** (Products → Inventory → Export: Available, Committed, Unavailable, Incoming and On hand for each variant and location; "not stocked" rows are left out) and **Prozo → Stock** (the warehouse's own count; its column names are a best guess, so check the mapping): each row is a count of one SKU at one place on one day, dated the day it was imported unless the file has its own date, and the screens use the most recent one; **PayU → Transactions, Refunds and Settlement** (every payment attempt with its mode, status, fee and GST and payout; the refunds; the payouts to the bank); **Shopify → Products** (the *Cost per item* column becomes each SKU's product cost in Cost Master, matched by SKU). Prozo's other reports and other payment gateways don't exist yet, so for now those uploads are
  checked and stored but the screen says "No importer for this report yet" and no dashboard uses them.
  Every row an importer loads is written to a ledger, so **Roll back** in Import History puts things back
  exactly, including rows that an update had changed. A roll back is refused while a *later* import has
  changed any of the same records (it would silently undo that import too): roll the newer one back first.
  A failed import that had already loaded some records can be rolled back as well, and a restarted import
  starts by taking back what its first attempt had loaded, so nothing is counted twice.
- An order is matched by Shopify's order **Id** when the file has it and by its **number** otherwise, and the
  two are tied together, so exports with and without the Id column don't store an order twice. A campaign,
  ad set or ad is matched by id or name the same way (two different ids are never merged, even with one name).
- No export to hand? The upload step offers **Download a sample file** for each report that has an importer:
  about 1,600 made-up orders in Shopify's format, made-up Meta and Google reports over the same 90 days, a
  made-up Prozo shipments report, made-up PayU reports, a made-up Shopify products file (with each product's cost) and made-up stock files (Shopify's Inventory export and Prozo's stock report, shaped to show every stock situation) for those orders, all named `SAMPLE-…`. While one is loaded, every screen and export says that some of what it shows is sample
  data; roll the import back to remove it.

## Dashboards, Import and Export buttons

Revenue, Orders, Customers and Products are live once Shopify orders are imported, and Meta Ads, Google Ads,
Channel Performance (spend, MER, CAC, cost per purchase) and Attribution once ad reports are imported, and
Shipping, Delivery, RTO, NDR and Returns once Prozo shipments are imported, and Transactions, Payment Success, Refunds and
Gateway Fees once PayU reports are imported; the Overview shows the sales, marketing and RTO tiles. **Data → Reconciliation** (orders against parcels and payments, every gap shown) and **Data → Data Quality** (what is missing or unusable in the imports, why and what to do) check the data itself. **Inventory** has four screens from a stock file (Shopify's Inventory export or Prozo's stock report): Stock Overview, SKU Analysis (days of cover against how fast each SKU has been selling), Stock Alerts (limits you set, which also raise alerts) and Forecast (when each SKU may run out: an estimate, and labelled as one); the rules are in [docs/metric-definitions.md](docs/metric-definitions.md#inventory-exact-rules). **Reports** are ready-made Excel workbooks (daily, marketing, product, shipping and RTO, payments, profit and loss, data trust): each is the exports that belong together for the dates chosen, holds only the sheets your role may see, and ends with a sheet saying which data is missing or incomplete and how each figure is worked out. **Alerts** tells you when a figure crosses a threshold you set (net revenue falling, RTO or cancellations rising, payment success or MER falling, CAC, gateway fees, contribution margin, and how old each source's last file is): each is checked over the latest days the files cover, is never raised from a figure its own screen calls Partial, states what was measured and never guesses why, and shows only to people whose role can see that figure (the rules are in [docs/metric-definitions.md](docs/metric-definitions.md#alerts-exact-rules)). **Profitability** has Cost Master (where product costs, packaging, fee and shipping rules and expenses are kept) and, once orders are imported, Contribution Margin, Product Profitability and the P&L, each line marked actual, estimated, partial or missing, with what is left out listed (the rules are in [docs/metric-definitions.md](docs/metric-definitions.md#cost-master-the-inputs-to-every-margin)). Each screen has the global date range and comparison from the header, KPI tiles with the change
against the comparison period and a label for how far to trust each figure (*Actual*, *Calculated*,
*Partial*), and says plainly when the period is only partly covered by the imported orders: before the first
file, after the last, **or in a gap between files** (import January and March, look at February). A change
against the earlier period is shown only when both periods are fully covered. Every formula is
written down in [`docs/metric-definitions.md`](docs/metric-definitions.md) and shown under each screen's
"How this is calculated".

- **Import** (top right of each screen) opens the Import Center for the sources your role may import;
  **Export** offers each dataset as **CSV** or **Excel**. A role only sees the buttons it may use, and the
  server checks again (`/api/export/[dataset]`; downloads are in the activity log).
- CSV and Excel carry the same rows, a totals row, and an "About this export" block (period, definitions, how far
  the imported data reaches, a sample-data warning): a sheet in Excel, and below the table in the CSV so it
  travels with the numbers. Exports of sample data also start `SAMPLE-` in their file name. In the Excel file, totals and derived columns (net revenue, average order value) are
  **live formulas**, so editing a cell recalculates. CSV percentages are percentage points, and cells that
  could be read as formulas by a spreadsheet are defused.
- A division by nothing shows a dash, never 0 or infinity.

## Backups

While the app runs, a backup is made every 24 hours and **proved by restoring it into a scratch database** and comparing every table (`lib/backup/`). Settings, Backups shows the state. In a terminal: `npm run backup` (now), `npm run backup:list`, `npm run backup:restore -- latest --into <new name>` (never over an existing database). Retention and the restore steps are in [docs/backup-restore.md](docs/backup-restore.md). Copy `uploads/backups` off this computer now and then.

## Tests and checks

- `npm run check` — the gate before keeping a change: lint, type check and unit tests (add `-- --db` for the database tests, `-- --build` for the production build, which writes to `.next`: stop the installed app first). `.github/workflows/ci.yml` runs the same on a remote once there is one.
- `npm test` — unit tests (formulas, parsing, exports and their formulas, access rules, ...).
- `npm run test:db` — tests against the database: they push generated sample files through the real import
  pipeline and compare every metric with figures worked out independently, and check that rollbacks restore
  everything exactly. They use a database of their own (`<your database>_test`, created and migrated on the
  first run), so they are safe to run while `npm run dev` is up and never touch your data. The database
  server has to be running (`npm run db:start`).

## Brands

One sign-in can open several **brands** (businesses): the switcher at the top of the sidebar (top bar on a phone) shows the brand the dashboard is
on and changes it, staying on the same screen with the same dates. Each brand keeps its own orders, ads, shipments, payments, costs, stock, alerts,
imports, team, roles, custom roles and activity log; nothing is added across brands and nothing shows in another. The same person can be Owner of
one brand and Analyst of another.

- **Add a brand**: Settings → **Brands** (or the switcher's "Add a brand"), for Owners. It starts empty, with the person who added it as its Owner,
  and you land in it (the Overview shows the setup checklist).
- **Give an existing person a brand**: Settings → Users → **Add an existing person** (their email and the roles they get *here*). Their password,
  authenticator and other brands are untouched; nothing is sent to them.
- **What follows a person into every brand**: their password, authenticator and sign-in pause are one. So an Owner or Admin may reset those for
  someone only if they could do it in *each* of that person's other brands too (an Admin of one brand can't take over an Owner's account through
  another); otherwise the person changes them themselves from their account menu. Two-step is required of a person if ANY of their brands requires it.
- **Turning a person off** (Users → Disable) switches them off in this brand only, and ends their sessions; the account itself is off when it is off
  in all of them.
- How it works: a membership says which brands a person may open and their roles in each; the brand in use is a cookie that is checked against the
  memberships on every request (a made-up value changes nothing), and everything downstream still reads `user.businessId`, which is now the brand
  in use. Activity is logged with the brand it happened in. Roadmap row 29 and [plan-v2.md](docs/plan-v2.md) have the rest of the plan.

## Connections: keys the app reads by itself

**Settings → Connections** (Owners and Admins, per brand) keeps one read-only key per platform and has the app read it on a schedule:
**Shopify** (orders, product costs, stock by location) and **Meta Ads** (campaigns by day). Google Ads, PayU and Prozo keys can be
saved there but those platforms are still imported as files. The steps for every key are in [docs/connect-guide.md](docs/connect-guide.md).

- **A sync is an automated import.** The platform's answer is written as the file its own export would be and goes through the same
  upload, check, confirm and load as a file a person uploads (`lib/connections/runner.ts`), so raw rows are kept, a record is never
  counted twice, coverage labels work, and **Data → Import History → Roll back** undoes a read exactly. Its file name starts "API sync".
- **Shopify** is connected with a Dev Dashboard app's Client ID and Client secret (exchanged for a 24-hour token held in memory only and renewed by itself), or with an older `shpat_` token.
- **Keys** are checked with the platform before they are kept, sealed with AES-256-GCM (a key of its own derived from `AUTH_SECRET`,
  `lib/connections/vault.ts`) and never sent to a browser: the screen gets the last four characters and nothing else. A message from a
  platform that repeats a key is scrubbed before it is stored or shown. Changing `AUTH_SECRET` makes saved keys unreadable: replace them.
- **Who reads, when:** the import worker (`scripts/worker.ts`, started by `npm run dev` and by the launcher) looks every 30 seconds for
  connections that are due or were asked for ("Read now") and starts up to two at a time without blocking the import loop. A read that was
  cut off (the PC was switched off) is released at the next start. After a failure the wait doubles each time, up to six hours.
- **What is read:** Shopify orders changed since the last read (ten minutes earlier, so nothing slips between two reads; the first read
  starts three days before the newest order the brand already has, or a year back), product costs at most daily, stock at most every six
  hours; Meta campaigns by day, re-reading the last three days each time (Meta restates recent days), three months on the first read.
  Shopify's API version is `SHOPIFY_API_VERSION` in `lib/connections/shopify.ts`, Meta's `META_API_VERSION` in `lib/connections/meta.ts`.
- **Tests:** the pure parts are unit-tested; `lib/connections/connections.db.test.ts` runs reads through the real importers against the
  database (Shopify orders, costs and stock; Meta campaigns), with a fake platform standing in for the internet (`fake-http.ts`).
  Reaching a "platform" on this computer is possible only with `D2C_ALLOW_LOCAL_CONNECTORS=1` outside production (for the browser tests).

## Accounts and roles

Settings → **Users** (Owner and Admin only) creates accounts. A new account gets a temporary password,
shown once (copy it then; it can't be looked up later), and its owner must choose their own at first
sign-in. Accounts are disabled, never deleted. **Roles** are the seven built-in ones (Owner, Admin,
Marketing, Operations, Warehouse, Finance, Analyst, shared by every brand) plus custom roles you create from 21 permissions:
one per dashboard area, one per import source, and account management. A custom role belongs to the brand that made it. An account can hold several
roles in a brand and gets everything they allow together.

Settings → **Team setup** adds up to 25 people in one go (email, optional name, one role each) and then shows the
**sign-in list**: each person's ID (their email), temporary password, role and the address to open. Copy one person's
message to send them only their own sign-in, copy the whole list, or download it as a CSV. It goes through the same
`createAccount` as the one-at-a-time form, so every rule below applies; someone who can't be added (an email already in
use, a role you may not give) stays in the form with the reason while the rest are created. The passwords exist only in
the page: the server never keeps them, so copy them before leaving. The address starts as the one you opened the page
from; if that is `localhost` the page warns that your team can't use it, and you replace it with the address they will use.

The rest of **Settings** is also for people who manage accounts:

- **Business** — the name (shown in the sidebar and on every export), the time zone and the month the financial year starts.
  The time zone decides where one day ends and the next begins, so changing it moves orders, parcels and payments between days
  on every screen (nothing imported is altered); the financial-year month moves *Year to date* and the quarters. The currency is
  shown and fixed at rupees: the app has no exchange rates. A change is saved in one step, validated (a real time zone from the
  list, a month from one to twelve, a name of 2–80 characters), and written to the activity log.
- **Connections** — a key per platform per brand, and the app reads Shopify and Meta Ads by itself (see "Connections" below).
- **Integrations** — what is connected to what, as it really is: for each of Shopify, Meta Ads, Google Ads, Prozo and PayU it shows
  the files imported, the last one (when, by whom, how many rows, which dates), the reports the app reads and those it can only
  store, and whether a key is saved and working. It asks for no credential itself; keys go on Connections.
- **Activity log** — every audit entry of the business in plain words (accounts and roles, settings, costs and expenses, imports,
  downloads), newest first, fifty to a page, filtered by kind, person, a word and dates (days in the business's time zone), with a
  CSV or Excel download for the dates chosen. It shows only this business's people's entries; passwords and codes are never recorded.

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
- **Two-step sign-in** (the "dynamic password"): until an account has it, every screen shows a note with a link to turn it on; or account menu → *Two-step sign-in* (it shows *On* or *Off*). Scan a QR code with any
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
  *Unlock* it, and `db:reset-password` lifts it too. Each try is taken in the database before the password or
  code is checked, so a burst of parallel guesses can't all be judged against the same "not paused yet".
  Setting the app up asks for the password again, so a stolen session can't enrol someone else's phone.
  Lost the phone and the recovery codes, and no other Owner? `npm run db:reset-password -- you@example.com
  --clear-two-step` sets a new password and turns two-step off. All of this is in the audit log and the activity feed.
- Every response carries security headers (`next.config.ts`): no framing by other sites, no content-type
  sniffing, a trimmed referrer, and HSTS in production. There is no script-source policy yet.
- Not built yet: emailed reset links and emailing temporary passwords (hand them over yourself), and SMS or
  email codes (they need a sender to be configured; the authenticator app needs nothing).

## Project structure

- `app/` — Next.js App Router. `(app)/` holds every authenticated screen under the shell
  layout; `[...slug]/` is a catch-all that says **Coming soon** for any screen in `lib/nav.ts` that doesn't
  have its own route yet (a real route file takes precedence). Such a screen is flagged `soon: true` in
  `lib/nav.ts`, which puts a "Soon" pill beside it in the sidebar and hides the date filters on it; a test
  (`lib/nav.test.ts`) fails if a screen is flagged `soon` while it has a page, or has no page and isn't flagged.
  Building a screen means adding its route file and deleting its flag.
- `auth.ts`, `proxy.ts` — Auth.js config and route protection (`proxy.ts` is Next.js 16's
  renamed `middleware.ts`).
- `components/` — `ui/` (tiles, badges, buttons, notices, empty states, popover) and `shell/`
  (sidebar, header, filter bar). `features/` — screen-specific pieces (overview, module empty
  state, `imports/` for the Import Center wizard and history table).
- `app/api/imports/` — the import API (upload, mapping, validate, confirm, cancel, rollback,
  rejected-rows download). `app/api/export/` and `app/api/samples/` — downloads. Routes aren't covered by
  `proxy.ts`, so each one checks the session itself.
- `prisma/` — `schema.prisma` (the data model), `migrations/`, and `seed.ts`.
- `lib/` — logic with no UI in it, so it can be reused unchanged when Phase 2 replaces manual
  upload with API sync: `date-range.ts` (global filters), `format.ts` (INR formatting, deltas),
  `nav.ts` (navigation plus each screen's data prerequisites), `requirements.ts`, `kpis.ts`,
  `coverage.ts`, `db.ts`. Unit-tested with `npm test`. `lib/imports/` is the import engine
  (parsing, type inference, mapping, validation, the job runner and service layer); a source
  importer is an `ImportDefinition` (in `lib/imports/definitions/`) registered in `lib/imports/registry.ts`.
- `lib/metrics/` — the metrics: `formulas.ts` (pure arithmetic, each formula readable and tested on its own),
  `sales.ts`, `marketing.ts` and `profitability.ts` (the SQL; `profit-statement.ts` decides what each profit line is and how far to trust it), `definitions.ts` (the wording shown on screens and in exports),
  `kpis.ts` and `marketing-kpis.ts` (tiles and how far to trust them). `lib/export/` — one `ExportDocument` becomes a CSV or an Excel workbook with live
  formulas (`csv.ts`, `xlsx.ts`, `formula.ts`, the datasets in `datasets.ts`, who may download what in
  `catalog.ts`). `lib/dashboard/` — what a dashboard screen needs from the request (period, comparison,
  permissions). `lib/samples/` — the made-up sample files and the independent figures they are checked against.
- `lib/costs/` — Cost Master: the cost types, the history of a cost over time, validation, the services that change costs and expenses (with audit entries) and the queries behind the screen. `features/costs/` holds its forms.
- `lib/access/` — accounts and roles: the permission catalog and built-in roles, the rules for who may
  change whose account, the services behind Settings, and the database lookup that turns a session
  cookie into a person. Most of it is pure and unit-tested. `features/access/` holds its screens.
- `scripts/dev.mjs` — what `npm run dev` runs (database check, worker, web app).
  `scripts/worker.ts` — the import worker. `scripts/local-db.mjs` — the
  `db:start`/`db:stop`/`db:status` helper. `scripts/reset-admin-password.mjs` — `db:reset-password` and `db:set-password`.
- `docs/` — requirements, metric definitions, and milestone roadmap. Kept up to date as the
  project progresses.

Other folders (`services/`, `connectors/`, etc.) are added as their milestones reach them
rather than scaffolded empty upfront.
