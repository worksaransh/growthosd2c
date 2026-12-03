# D2C Growth Command Center: the whole project in one page (2026-11-14)

## What it is

One dashboard for the D2C business (Luxor Office and its brands) that puts **sales, ads, shipping, payments, costs and stock** in one place, so you can see what is selling, what it costs, what is profitable, where money and parcels are stuck, and what needs attention today. It runs on your own computer with its own database. You sign in with an ID and password (and an authenticator code if you turn it on), and you can run it from a desktop shortcut or install it as an app.

It never invents numbers. Where data is missing it says so (**Partial**, **Missing**, **Estimated**), made-up sample data is always named `SAMPLE-` and labelled, and every import can be undone exactly.

## How the data flows

```
Shopify / Meta / Google / Prozo / PayU  --(export a file, or a read-only key for Shopify and Meta)-->  Import Center
   -> every row kept as it came (raw layer)  -> checked, duplicates ignored
   -> loaded into one common data model  -> metrics worked out live
   -> screens, Excel/CSV downloads, ready-made reports, alerts
```

Every source can be a **file you export and import**. **Shopify and Meta Ads can also be connected by a read-only key** (Settings → Connections): the app then reads them by itself on a schedule, and each read goes through the same import pipeline as a file (same checks, history and exact undo). Google Ads, PayU and Prozo are still files only; their keys can be saved for later. How to connect each app is in [connect-guide.md](./connect-guide.md).

## What is in it (built and working)

**Screens (55 pages)**, grouped as in the sidebar:

| Group | Screens |
|---|---|
| Overview | Business performance, with a setup checklist for an empty brand |
| Sales | Revenue, Orders, Customers, Products |
| Marketing | Meta Ads, Google Ads, Channel Performance, Attribution |
| Profitability | Cost Master, Contribution Margin, Product Profitability, P&L |
| Operations | Shipping, Delivery, RTO, NDR, Returns |
| Inventory | Stock Overview, SKU Analysis, Stock Alerts, Forecast |
| Payments | Transactions, Payment Success, Refunds, Gateway Fees |
| Data | Import Center, Import History, Data Quality, Reconciliation, **Source check** |
| Reports | 8 ready-made Excel workbooks (daily business, marketing, product, shipping and RTO, payments, profit and loss, inventory, data trust) |
| Alerts | 12 thresholds you set (revenue falling, cancellations, ad spend, MER, CAC, RTO rate, payment success, gateway fees, margin, stock days, how old each file is) |
| Settings | Access overview, Users, Team setup, Roles, Brands, Business, **Connections**, **Backups**, Integrations, Activity log |
| Account | Change password, Two-step sign-in, Install as an app |

**Importers (13):** Shopify orders, products (costs) and inventory; Meta campaigns, ad sets and ads; Google campaigns; Prozo shipments, **NDR report** and stock; PayU transactions, refunds and settlement.

**On every data screen:** KPI tiles with the change against the previous period and a label for how far to trust each figure; charts and tables; an **Import** and an **Export** button (CSV, and Excel with live formulas); a note when the period is only partly covered.

**People and safety:** accounts with temporary passwords you hand over, 7 built-in roles plus custom roles from 21 permissions, enforced on the server for every screen and download; two-step sign-in with an authenticator app and recovery codes; five wrong tries pause an account; everything is in the activity log; security headers.

**Brands:** one sign-in opens several brands, each with its own data, team, roles, imports and alerts, with a switcher and Settings → Brands.

**Connections:** per brand, a key for each platform (checked with the platform first, sealed in the database, never shown again, one per brand). Shopify (orders, product costs, stock) and Meta Ads (campaigns by day) are read automatically as often as you choose, with **Read now**, a plain **Needs a look** when a key stops working, and a longer wait between tries after failures. The background importer does the reading while the app runs.

**Backups:** a verified copy of the database every 24 hours while the app runs (each is restored into a scratch database and compared table by table), kept 7 days, 4 weeks and 6 months, with `npm run backup`, `backup:list`, `backup:restore` and a screen for Owners. Steps: [backup-restore.md](./backup-restore.md).

**Run anytime:** desktop and Start-menu shortcuts (start and stop), a launcher that starts the database, copies your data before any update, applies it, builds and starts the app; the app is installable (Chrome or Edge) and says plainly when it isn't running.

## What has been built, in order

| Done | What |
|---|---|
| ✔ | Foundation, login, database, app shell, import engine (upload, detect, map, check, dedupe, load, undo) |
| ✔ | Shopify orders, Meta, Google, Prozo, PayU importers, and the sales, marketing, operations and payments screens |
| ✔ | Cost Master, Contribution Margin, Product Profitability, P&L |
| ✔ | Reconciliation and Data Quality (where Shopify, the courier and the gateway disagree, and what is missing) |
| ✔ | Settings, Alerts, Reports, Inventory (stock importers and the four stock screens) |
| ✔ | Accounts, roles, Team setup, two-step sign-in, sign-in throttling |
| ✔ | An independent audit (2026-11-06) and a review (2026-11-13): the serious findings fixed, each with tests |
| ✔ | Install as an app, launcher and desktop shortcut |
| ✔ | Brands |
| ✔ | A plan for the new look and the API connections ([plan-v2.md](./plan-v2.md)) |
| ✔ | Connections: the key vault, the Connections screen, the scheduler, and the Shopify and Meta connectors |

**Size:** about 54000 lines (code, tests and SQL), 44 database tables, 90 test files with about 1,570 tests (931 unit tests and 639 database tests that push generated files through the real import pipeline and compare every figure with a separately worked-out answer). About 45 commits, one per milestone.

## What is real and what is not

| Data | State |
|---|---|
| **Luxor parker** brand: Shopify orders | **Real**: 1,229 orders (13 Jun to 6 Nov 2026) from `orders_export_1.csv`. **Checked against that file** (2026-11-14): every total ties to the paisa; three repeated order lines had been dropped by the importer (fixed; re-import the file with *Update it* to restore ₹1,618 and 3 units). **Not yet compared with Shopify's own report**: the Parker store is not the one the connector reads. See [reconciliation-2026-11-14.md](./reconciliation-2026-11-14.md) |
| Prozo in that brand | **Real** files imported 13 Nov: 1,320 shipments (parsed) and 32 NDR rows (stored raw only: no NDR importer yet). Not checked against Prozo's own reports |
| **LUXOR CRAYOLA** brand | **Real**, read by the Shopify connection: 148 orders (17 Sep to 13 Nov 2026), 33 stock rows, 33 product costs. **Ties to Shopify's own Sales report to the paisa** for 17 Sep to 13 Nov (one cancelled order is the only, explained, difference). Orders before 17 Sep are missing (the key reads 60 days). The comparison was done by hand; it is not yet recorded as a Verified check in the app |
| **QA Test Business** | **Test data** (1,627 made-up orders) from my testing. Say "remove QA" and I delete it |
| Meta, Google, PayU importers | Built on the platforms' documented formats and best-guess column names. **No real file has been tried**, so the first real file may need a column fixed in the mapping step (and a code fix from me) |
| Shopify products and inventory importers | Used for real through the Shopify connection (33 rows each); no export file tried |
| **Connections** (Shopify, Meta) | **Shopify: used on the real Crayola store** (works; orders tie to Shopify's report). **Meta: tested against pretend servers only**; a real token has not been tried, and its figures need comparing with Ads Manager |

## Pending (agreed, not started)

1. **The new look** (plan-v2, step 2): header with the brand switcher, data-freshness pill and search; one Data health tray instead of stacked banners; regrouped menu; a new Overview; loading and empty states; a better phone layout.
2. **More API connections**: PayU, Google Ads and Prozo (Shopify and Meta are done). Each needs something from you: PayU key and salt, Google Ads API access on a Google Cloud project (may be slow), Prozo's API access and documentation (ask now). Their keys can already be saved on the Connections screen.
3. **All brands** roll-up (one screen comparing brands).
4. **Always-on hosting**, for seconds-level Shopify updates and for a team that can open it without your PC. You chose "this PC for now".
5. **Start with Windows** (opt-in, not switched on): `npm run app:shortcuts -- -Autostart on`. Until then, after every restart you double-click the shortcut.

## Missing, or not built (honest list)

**Needs something from you**
- Real files from Prozo, PayU, Meta and Google (a few days each) to confirm the column names.
- A check of the Shopify figures against the store's own reports.
- Decisions that change the maths: whether your selling prices include GST (GST is shown beside margin, not deducted), whether Prozo's total includes GST, which alert thresholds you actually want.

**Reports and importers not built:** Prozo NDR, RTO, delivery-status, stock-movement, purchases and warehouse reports; Google keyword, search-term and Shopping / Performance Max reports; Shopify customers and refunds files (refunds already come from the orders file); other gateways (for example Razorpay); other sales channels (marketplaces).

**Features not built**
- Anything by email or SMS: password-reset emails, alerts sent out of the app, scheduled or emailed reports.
- Hosting for a team, a domain, HTTPS. Today it works on this computer only.
- Backups are made every 24 hours while the app runs and each is proved by restoring it (Settings, Backups), but only while the computer is on, and the copies are on the same disk: copy `uploads/backups` somewhere else now and then. They are not encrypted.
- Several currencies (everything is rupees).
- Push notifications; the Mac or Linux versions of the shortcuts (the launcher is Windows-first).

**Known rough edges** (from the audits, not fixed): turning two-step on or off doesn't sign out other sessions; sessions last 30 days; a campaign that is renamed in the ad platform counts as a new campaign (so spend can double until the old one is dealt with); an ad account that is not in rupees is not converted; customers are matched by email, not phone; some charts draw a day with no data as zero; share bars in some lists use the top rows as 100%; keyboard focus handling in the phone menu and popovers; a very wide custom date range isn't limited; no automated deployment or build check. They are listed in [audit-2026-11-06.md](./audit-2026-11-06.md).

**Things that depend on the computer being on:** the app, its database, every alert check and every automatic read (Shopify, Meta) only run while this PC is on and the app is started. After a gap the reads catch up from where they stopped.

## How you use it day to day

1. Double-click **D2C Command Center**. Sign in (and enter the authenticator code if it is on).
2. Pick the brand. Import the newest files (Data → Import Center).
3. Read Overview and Alerts; open the screens you need; download Excel or a report.
4. Stop it from the Start menu's **Stop D2C Command Center** if you want the computer's memory back.

## Where things are

| Look in | For |
|---|---|
| `README.md` | Setup, running, accounts, brands, the launcher |
| `docs/your-steps.md` | **Every step that needs you, one click at a time** (Meta token, checks, Parker fixes, backups, PayU, Google Ads, Prozo) |
| `docs/connect-guide.md` | **How to connect every app** (files for all; a key for Shopify and Meta) |
| `docs/plan-v2.md` | The plan for brands, the new look and the APIs |
| `docs/roadmap.md` | Every milestone and its status |
| `docs/requirements.md` | Every decision made, and every open question |
| `docs/metric-definitions.md` | The exact formula behind every figure |
| `docs/audit-2026-11-06.md` | The independent audit and what was fixed |
| `uploads/backups/` | Copies of your database made before updates (private; not in git) |
| `.env.admin` | Your saved admin sign-in (private; never share it) |

## Suggested order from here

1. Remove the QA test brand (say the word).
2. Add the Shopify key and the Meta token on **Settings → Connections** (steps in the connect guide), watch the first read, and compare a few figures with the store and Ads Manager.
3. Start the requests that take time: Google Ads API access, Prozo API access.
4. Send one real file each from Google, Prozo and PayU so their importers are checked.
5. The new look, then the PayU, Google Ads and Prozo connections.
