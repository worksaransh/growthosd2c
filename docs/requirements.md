# D2C Growth Command Center — Requirements & Discovery Log

This file is the living record of what we know, what we've assumed, and what's still open.
It gets updated every session per the project's working rule: every new file or answer updates this log.

## Vision

A unified D2C "business control tower" that replaces checking Shopify, Meta, Google, courier
panels, payment gateway dashboards, and inventory sheets separately. Single source of truth,
traceable to raw source data, with explicit confidence labeling on every number (no invented data).

## Scope

**Phase 1 (current):** Manual CSV/XLSX upload → detect source/schema → preview → map columns →
validate → dedupe → import into a normalized data model → dashboards.

**Phase 2 (future):** Same normalized data model, fed instead by API/OAuth/webhook connectors
(Shopify, Meta Marketing API, Google Ads API, shipping/payment/warehouse APIs) and optionally MCP
tool wrappers around those connectors. Phase 1's schema must not need to change shape for this —
only the ingestion adapter changes.

**Non-negotiable architecture rule:** `Source → Import/Connector Adapter → Raw Layer →
Normalization → Validation → Unified Data Model → Metrics Layer → Dashboard`. Dashboards never
read raw files directly, and never read Phase 2 API responses directly — everything lands in the
same unified model first.

## Status Log

- **2026-09-18** — Session start. Working directory (`D:\D2C Growth`) confirmed empty via
  recursive listing — zero files, zero subfolders. No business data has been inspected yet;
  nothing in this project is based on real data so far. Docs scaffold created. First-round
  "Business" discovery questions sent to user. Git repo initialized.
- **2026-09-18** — Business group answered (see below). Still zero data files uploaded. Sent a
  short second round (Operations: warehouse count, courier, payment gateway) so import-mapping
  templates can be pre-named — not gating file upload on it.
- **2026-09-18** — Operations round answered: fulfillment (warehousing + shipping/courier) both
  run through **Prozo**; payment gateway is **PayU**. Still zero files uploaded. Pausing further
  question rounds here — remaining groups (Revenue/Orders/Products/Marketing/Inventory/RTO/
  Customers/Profitability/Attribution/Forecasting/Dashboard prefs/Future integrations) are better
  answered by real exports than by more abstract Q&A; user's answer pattern (deferring to data
  twice, terse one-word answers on round 2) reads as a preference to move to real files now.
  Explicitly requested first uploads (Shopify orders export priority #1).
- **2026-10-31** — The generic Import Center is built and works end to end (upload, preview, column
  mapping, validation, review, import, rollback, history). It has only been exercised with
  synthetic files made for testing (labelled as sample data, since removed): no real export has
  been received, so **no source importer exists and no real data has been loaded**. Until real
  files arrive (Shopify orders first, then Prozo, Meta, Google, PayU) each upload stops at the raw
  layer. The first real file of each kind is what will define that source's column mapping.

- **2026-11-02** — Multiple accounts and roles added (Settings → Users / Roles), after the request
  "dev dashboard for multiple accounts with roles". Decisions made without asking, so they are easy to
  revisit: the default role-to-screen matrix (margins and costs, `view.profitability`, go to Owner,
  Admin, Finance and Analyst only; payments to Finance, Owner, Admin, Analyst; imports are per source:
  Marketing imports Meta Ads and Google Ads, Operations and Warehouse import Prozo, Finance imports
  PayU, Analyst imports nothing); Admin can do everything except touch Owners; accounts are disabled,
  never deleted; temporary passwords are generated and shown once rather than chosen by the admin;
  roles are global (one business). To change a built-in role edit `BUILT_IN_ROLES` in
  `lib/access/permissions.ts`, or create a custom role from the Roles screen. Open for the owner to
  confirm: whether Finance should also see Marketing spend, and whether Marketing should see margins.
  An independent review the same day found no critical problems; fixed as a result: access changes now take a
  per-business lock (two Owners acting at once could have demoted each other and left no Owner), turning an
  account off ends its sessions (re-enabling used to revive them), Owner is withheld from an account still on
  its temporary password, a duplicate-file notice no longer names another source's import, and the activity feed
  is per business. Still open: whoever creates an account (an Admin, say) knows its temporary password until
  the holder changes it, so check "Last sign-in" before giving Owner, and decide whether giving Owner should
  always reset the person's password. Roles are global (the table has no business column); a second business
  would need them scoped first.
  Later the same day the sign-in page was redesigned and gained a Forgot password screen (how a reset works with
  no email service: through an Owner or Admin, or `db:reset-password` on the host) and a "Set up an authenticator
  app" note marked *Coming soon*. Open for the owner: whether to build real two-step sign-in with an authenticator
  app (TOTP). It would need a QR/setup screen, recovery codes, a code step at sign-in, attempt limiting, and a way
  for an Owner to reset it for someone who lost their phone, so it was not started on a request to "mention" it.
- **2026-11-05** — On the request "make dynamic system login and password", **two-step sign-in with an
  authenticator app was built** (the open question above), reading "dynamic password" as the code that changes
  every 30 seconds. That is an assumption: if "dynamic" meant something else (codes by email or SMS, say), those
  need a sender configured (an SMTP account or an SMS gateway) and were not built. Decisions made without asking:
  it is optional per person unless an Owner makes it compulsory (Settings → Access overview); ten one-time
  recovery codes are issued at setup; five wrong tries in a row pause an account for 15 minutes, which also
  throttles guessing the 6 digits; an Owner or Admin can reset it for a lost phone or unlock a paused account
  (an Admin can't touch an Owner's). The sign-in form now says when the database is down instead of calling it a
  wrong password, and the local database starts with no window to close. Still open: whether Owners should be
  made to use two-step regardless of the company-wide switch.
- **2026-11-05** — The same message also asked for "import and export button, all formula proper working … this is
  basically D2C data analysis, ads and growth and finance system, managed fully". Read as: Import and Export buttons
  on every data screen, the formulas correct, and the whole chain (import → metrics → dashboards → finance) working.
  That is a lot, so it is being built source by source; **the sales side is done** — the Shopify orders importer,
  the Revenue / Orders / Customers / Products screens and the Overview's sales tiles, Import and Export buttons on
  them, CSV and Excel exports whose totals are live formulas, and downloadable sample files (made-up, named
  `SAMPLE-…`, labelled everywhere they show). Decisions made without asking: net revenue = gross − discounts −
  cancellations − refunds (a cancelled order is taken out in full; refunds are dated to the order because the
  export carries no refund date; shipping and GST are not part of it, as Indian prices include GST); an order's day
  is its day in the business's time zone; a customer is identified by email, then phone; "new" means no earlier
  order in the imported history. **Still open:** the Shopify importer is written against Shopify's standard "Export
  orders" columns, not a file from this store, so please upload a real export (a small one is enough) to confirm the
  mapping; the screens for ads, shipping, payments, profitability and inventory stay empty until their importers
  exist (Meta, Google, Prozo, PayU, then the cost rules), and those need real exports too.
- **2026-11-05 (later)** — **The ads side is done**: Meta Ads (campaign, ad set, ad) and Google Ads (campaign)
  importers, the Meta Ads, Google Ads, Channel Performance and Attribution screens, the Overview's marketing
  tiles, exports, and sample files. Decisions made without asking: a campaign imported at more than one depth is
  counted once (the shallowest depth per campaign and day); an export whose rows each cover a date range is
  rejected, because spend can't be spread over days without inventing it, so **Meta exports need the Day
  breakdown**; rows in another currency are rejected; conversions and their value are stored as the platform
  says, and "not reported" is kept apart from zero; ROAS is only ever the platform's own claim, over the spend
  that came with it, and MER (Shopify net revenue ÷ spend) is the one number that needs no attribution; CAC and
  cost per purchase are always two numbers. **Still open:** please send one real Meta and one real Google export
  (a few days is enough) to confirm the column names; keyword / search-term / Shopping reports are not built;
  Shopify's export doesn't say which ad an order came from, so a Shopify-attributed ROAS isn't possible.

- **2026-11-06** — Independent audit of the whole project (docs/audit-2026-11-06.md) and the high-severity findings
  fixed. Numbers: a refund is counted up to what the order's items were worth after its discount (Shopify's refunded
  amount includes shipping, which gross revenue never had, so a fully refunded ₹400 order with ₹50 shipping showed
  −₹50); coverage now sees gaps between imported files and a period across one is "partial"; a change against the
  earlier period is shown only when both periods are whole; blended ad figures need every ad platform in use to
  cover a day. Imports: an order named by its Id in one file and by its number in another is one order (also when the
  Id is on only the first row, or Excel has turned it into "5.1E+12"); a campaign, ad set or ad named by id in one
  file and by name in another is one (two different ids never merge); a restarted import first takes back what its
  first attempt loaded; rolling back is refused while a later import changed the same records; a failed import that
  loaded part of its data can be rolled back and its clean-up errors are no longer swallowed; rows of an order that
  are far apart in the file no longer lose line items; CSV exports carry the notes (sample data, coverage) below the
  table and sample exports start `SAMPLE-`. Sign-in: tries are taken atomically before the password is checked (a burst
  of parallel guesses is no longer all evaluated); setting up the authenticator app asks for the password; `db:reset-password
  --clear-two-step` for a lost phone with no other Owner; security headers. Decisions made without asking: refunds are
  capped per order (rather than importing refund lines, which the standard export doesn't have); matching never
  changes a stored id (so rollback stays exact); an import is refused as "wrong order" only when a later import changed
  the same records, not merely because it is later. Not fixed, on purpose: turning two-step on or off does not end other
  sessions (JWT sessions have no per-session id, and accepting a client-supplied version would reopen the revocation
  hole), chart zero-fills and the other front-end findings, CI and deployment, PII retention (see the audit's section 9).
- **2026-11-06 (later)** — On "make it fixed password, also make team build setup, and if any features is missing then
  mention coming soon but add everything in this dashboard". Read as three things, each an assumption that is easy to
  change. (1) **Fixed password**: a permanent password for the first admin that isn't typed at the hidden prompt. It
  lives in `.env.admin` (git-ignored); `npm run db:set-password` applies it and `-- --new <email>` makes a random one,
  never printed. It is plain text on the machine that runs the app, which is the point (readable, editable), so on a
  shared or hosted machine delete the file after signing in. (2) **Team setup**: Settings → Team setup adds up to 25
  people at once and shows a sign-in list (ID, one-time temporary password, role, address), as the earlier "list of id
  and password and url" asked; each person still gets their own generated password and must choose their own at first
  sign-in, rather than one shared default password everyone knows. If "team build setup" meant putting the app on a
  server the team can reach (hosting, a domain, HTTPS), that is **not built and was not started**: say so and it
  becomes its own piece of work (the audit lists CI and deployment as open). (3) **Coming soon**: every planned
  screen is in the navigation, and the 24 not built yet carry a "Soon" pill and a Coming soon page (what it will need,
  what it will show) instead of an "upload to unlock" prompt that couldn't unlock anything. The four added to the
  plan: Cost Master (under Profitability: product costs, shipping and payment-fee rules, fixed expenses), and
  Business, Integrations and Activity log (under Settings). Prozo and PayU files can be uploaded and are stored, but
  have no importer, so the screens that need them say so. Also found, not asked for: the first real file is in. The
  database shows a real Shopify export (`orders_export_1.csv`, 1,454 rows, 1,229 orders, 13 Jun to 6 Nov) imported into
  Luxor Office on 2026-11-06 with no rejected rows, so the Shopify mapping holds for at least that file; the figures on
  the screens still need checking against the store's own reports. **Still open:** who may edit costs once Cost Master exists
  (a new permission for Finance, or `view.profitability` as now), and whether Integrations means API sync for all five
  sources or only some.

- **2026-11-12** — **Prozo shipments and the Operations screens are done** (Shipping, Delivery, RTO, NDR, Returns; the
  Overview's RTO tile; exports; a sample file), after "continue and complete this". Decisions made without asking: a parcel
  counts on its pickup day and is judged by the latest report; delivery and RTO rates are worked out only over parcels whose
  journey has ended (delivered or returned), so parcels still on their way don't pull them down, and a period whose parcels are
  mostly in transit says so; shipping cost is summed only over parcels whose report carried a charge, with how many that is
  shown; a parcel is tied to its Shopify order by the order reference at the time the figures are worked out. **Still open:**
  Prozo's columns are a best guess, so please send one real Prozo shipments export (a few days is enough); the report's GST
  treatment (whether the courier's total includes GST) decides whether shipping cost is before or after tax; returns after
  delivery (by product and reason) need a returns report.

- **2026-11-13** — The user could not sign in ("Invalid email or password") and asked again for a fixed ID and password, the authenticator code at
  every sign-in, and a PWA install feature "in my desktop shortcut… which will run anytime". Done: the saved password (`.env.admin`) was re-applied and
  the failed-try count cleared (the stored password is the generated one in that file; what was typed on the sign-in page was a different one). Accounts without two-step sign-in
  now see a note on every screen, and the account menu shows *On* or *Off*; two-step is NOT forced on (an Owner can require it for everyone in
  Settings), because someone who can't set it up would be locked out of every screen. The app is installable and has a launcher with a desktop shortcut
  (README, "Run it anytime"). Decisions made without asking: the launcher runs the finished build, not `npm run dev`; it listens on this computer only;
  a copy of the data is saved before any database update; start-up with Windows is opt-in. A password pasted in chat or shown in a screenshot is not
  used as the app's password: pick your own after signing in (account menu → Change password) so it never passes through chat.
- **2026-11-13 (later the same day)** — Two more asks, **answered but not built**, waiting for the owner's go-ahead and order:
  1. *"Everything will set up by API, is this possible, real time data manage."* Possible, and it is the Phase 2 the schema was designed for: the
     importers already write one normalized model, so an API connector is a second way in to the same tables. Per source: **Shopify** Admin API plus
     webhooks (orders, refunds, products, inventory; seconds behind the store); **Meta** Marketing API and **Google Ads** API (insights pulled every hour
     or so; the platforms themselves restate recent days, so "live" ad figures are always provisional); **PayU** settlement and transaction APIs (payouts
     are daily by nature); **Prozo** only if Prozo gives this account API or webhook access (to be confirmed with them). Each needs credentials that only
     the account owner can create (a Shopify custom app token, a Meta system-user token, Google Ads API access on a Cloud project and OAuth consent, PayU key and
     salt, a Prozo key). They would be typed into Settings → Integrations and stored encrypted, never sent in chat. File import stays as the fallback and
     for history. *(Shopify and Meta were connected on 2026-11-14, below: keys go on Settings → Connections.)*
  2. *"This project have option of multiple brand manage individual."* Half there: every record already belongs to one business (its own `business_id`, or
     its parent's), the screens and downloads read one business at a time, and the database tests run several businesses side by side. Missing: a person belongs to exactly one business, and there is no
     screen to add a brand or switch between brands. Building it means a membership table (a person's roles per brand), an active-brand switcher, and
     "Add a brand" for Owners. Open question for the owner: one sign-in that switches between brands (recommended), or separate sign-ins per brand. *(Answered and built on 2026-11-14, below.)*
- **2026-11-14** — The owner asked for a new UI/UX plan, a way to switch between brands, and every platform connected by API. [plan-v2.md](./plan-v2.md)
  is the plan for all three. The owner answered: **a separate store per brand**, **run on this PC for now** (hosting later), and **brands first, then the
  new look, then the APIs**. Brands were built the same day: one sign-in, a membership per brand with roles per brand, the brand in use chosen with a
  cookie that is re-checked on every request, a switcher, Settings → Brands (Owners add a brand), "Add an existing person", custom roles and the
  activity log kept per brand. Decisions made without asking: the same person's password, authenticator and sign-in pause are one for all their
  brands, so a brand's Admin may reset them only if they could in every one of the person's other brands (otherwise an Admin of one brand could take
  over an Owner of another); turning someone off applies to the brand only; two-step is required of a person if any of their brands requires it; the
  seven built-in roles are shared and custom roles belong to one brand; an Owner of any one brand may add a brand and becomes its Owner.
  Not built: the "All brands" roll-up, and per-brand connections (they arrive with the API work). *(Connections were built the same day, below.)*
- **2026-11-14 (later)** — **Connections: keys and automatic reading, for Shopify and Meta.** The owner asked for "auto sync" buttons and a place to add
  every API key. Built: Settings → Connections (a card per platform; add, test, replace and remove a key; Read now; Read everything now; automatic
  reading on or off with an interval from 15 minutes to a day), a key vault, a scheduler in the import worker, and the Shopify and Meta connectors.
  Decisions made without asking: **a sync is an automated import**, so nothing about imports changes (a read is a normal import named "API sync - ...",
  checked, deduplicated and undoable); keys are **per brand**, need the permission to manage accounts, are checked with the platform before they are kept,
  and are never shown again; **defaults**: Shopify every 30 minutes, Meta every hour; **windows**: Shopify orders by *updated at* with a ten-minute
  overlap, the first read three days before the newest order already held (or a year back for an empty brand), costs at most daily and stock at most every
  six hours; Meta re-reads the last three days each time and starts three months back; **failures**: a failed report is cancelled (not left in Import
  History) and read again next time, the wait doubles per failure up to six hours, a revoked key or missing permission reads "Needs attention" on the card;
  **a refused key is not retried**; Shopify's address must be a `.myshopify.com` address (so a key can only be sent to Shopify); **a Shopify app made in the Dev Dashboard is connected with its Client ID and Client secret** (the owner's app showed no token): the app swaps them for a 24-hour token (Shopify's client credentials grant), keeps it in memory only, renews it five minutes before it ends and once more if Shopify refuses it, and says plainly when Shopify answers `shop_not_permitted` (app and store in different organizations); an older `shpat_` token still works in its own box, and a Client secret pasted in the token box is recognised and explained; an order with more than 100
  line items stops the read with a message instead of dropping lines. Reading this computer instead of the internet exists only for tests
  (`D2C_ALLOW_LOCAL_CONNECTORS=1`, never in production). Open: no real key has been tried; Shopify's *read all orders* access decides whether orders older
  than 60 days can be read; whether Meta's figures match Ads Manager's own export; Google Ads, PayU and Prozo connections (keys can be saved, reading is
  not built); the "updated" count on a re-read order counts every order sent, whether or not it changed.

- **2026-11-14 (night)** — **Prozo and backups.** Decisions made without asking: a status word is read with underscores as spaces (Prozo's own form); "Total Attempts"
  means every attempt including the delivering one, so failed = attempts − 1 for a delivered parcel or one out for delivery now, and = attempts for any other parcel (an
  explicit failed count in a file wins); a column called "Pickup ..." is never the delivery location (a field can rule out headers by word, in saved mappings too); the NDR
  report only ever updates parcels already loaded and never writes a status or a location. **Backups:** one every 24 hours while the app runs; a backup counts only if its
  copy restored into a scratch database with every table's row count equal to the live one's (taken in the same snapshot); retention is the newest of each of the last 7 days,
  4 weeks and 6 months; only files this feature made are ever removed; a restore never writes over an existing database; only an Owner sees the Backups screen. **Open questions
  for the owner:** whether to re-import the Parker orders and Prozo files now (they change production data); where a weekly off-computer copy of `uploads/backups` goes; the Prozo
  MIS file has no charges, so shipping cost for these parcels is an estimate.
- **2026-11-14 (evening)** — **The next-phase brief** (nine phases: reliability, real-data validation, integrations, redesign, all-brands, backups, importers,
  notifications, audit). Started with phases 1 and 2. Decisions made without asking, and why:
  **Statuses.** Two were added to the five that existed: **Verified** (a person compared the figure with the source system's own report for exactly that period
  and they agree) and **Mismatch** (compared, and they don't). Actual and Calculated stay: they say where a figure comes from, Verified says it was checked.
  Only an Actual or Calculated figure can become Verified; an estimate, partial or missing figure never does; a Mismatch is not trusted by alerts; a check
  stops vouching the moment the imported orders change; a check needs the period to have ended and to be fully covered by imported orders; only Owners and
  Admins record one. **What a check compares** (four figures, because Shopify's refunds and cancellations are booked on different days from the dashboard's):
  orders placed; items less discounts with tax (Shopify total sales less shipping, returns put back); shipping; taxes, counting every order placed, cancelled
  ones included, as Shopify's report does; money within one rupee, counts exactly. **Findings from real data**, in [reconciliation-2026-11-14.md](./reconciliation-2026-11-14.md):
  Crayola ties to Shopify's report to the paisa; the Parker import lost three repeated order lines (fixed: an importer can now say its repeated rows are lines).
  **Ads.** An id wins over a name: an export with an id keeps one campaign through a rename (the latest name is shown); a name-only export can't follow a rename.
  Another currency is refused, never converted: this app has no exchange rates. **Customers.** A buyer is an email that looks like one, else a usable phone number;
  placeholders mean "no buyer" rather than one shared buyer; a phone-only order joins an email customer only when that is unambiguous. **Sessions.** 7 days idle,
  30 days absolute; the three two-step changes end other sessions, and only a server-made proof lets the changing session keep its cookie. **Ranges.** Five
  years at most. **Not done and why:** hosting and HTTPS (needs the owner's approval to expose anything), email and SMS (no provider chosen), PayU, Google Ads and
  Prozo connections (credentials or API access needed), Parker's Shopify report (the connector reads another store). Open questions for the owner: the Parker store's
  official Sales report totals (or a connection for it); whether the Crayola Shopify app has *read all orders*; whether to re-import `orders_export_1.csv` to restore
  the three dropped lines (it changes production data, so it was not done); a real Meta token.
- **2026-11-12 (later)** — **PayU importers and the Payments screens are done** (Transactions, Payment Success, Refunds,
  Gateway Fees; exports; sample files). Decisions made without asking: a payment counts on the day it was made, a refund on
  its refund day, a payout on its settlement day; the success rate is successful ÷ (successful + failed + backed out), with
  pending attempts in neither; gateway fees are summed only over payments whose report carried a fee, with how many that is
  shown, and GST on the fee is shown both with and without; a payment is tied to its order by the order number the report
  names or by the payment reference Shopify prints (so Shopify's "Payment Reference" column is now kept on the order). **Still
  open:** PayU's columns are a best guess, so please send one real PayU transaction report (and the refund and settlement
  reports if you use them); which gateway fields PayU's export really carries (fee, GST, settlement date) decides how much
  of the Gateway Fees screen can be filled; Razorpay or another gateway would need its own importer.

- **2026-11-12 (later still)** — **Cost Master and the Shopify products importer are done** (Profitability → Cost Master; the margin screens are
  next). Decisions made without asking: product cost is per SKU and held **from the start** the first time, and a later
  change starts **from the day it is entered** so earlier months keep their cost; packaging, handling and other per-order costs
  count on every order that stood; shipping, COD and payment-fee rules are **estimates used only while no courier or gateway
  report has the real figure**; a monthly expense is spread evenly over the days of each month; costs not set are left out and
  said to be, never counted as zero. **Who may edit costs** is now its own permission, *Costs and expenses* (Owner, Admin and
  Finance have it); *Profitability* alone is view-only. **Still open:** please send a real Shopify products export (the
  *Cost per item* column is only filled if the costs were entered in Shopify), say whether your selling prices include GST
  (it decides how the margin screens show GST), and whether returned (RTO) goods go back into sellable stock, which decides
  whether their product cost is counted.

- **2026-11-12 (and after that)** — **The profitability screens are done** (Contribution Margin, Product Profitability, P&L; exports). Decisions
  made without asking: margins are worked out **order by order** for the orders placed in the period, so every screen agrees; **an
  order whose parcel came back (RTO) is taken out of revenue and its goods assumed back in stock** (so no product cost), while its
  shipping both ways and its packaging still count; shipping and payment fees are the **real charge where a report has it, else the
  estimate rule, else left out and listed** (never zero); contribution is revenue kept less every known cost, then marketing, and is **not
  profit**; operating profit appears only once an expense is entered; GST is shown beside the margin, not taken off. **Still open:** do
  returned (RTO) goods really go back into sellable stock (the assumption above), do your selling prices include GST (if they do, the true
  margin is lower by the GST shown), and is there any cost per order we don't have yet (the courier's weight slabs, a customer-care
  cost, packing labour).

- **2026-11-12 (and then)** — **Reconciliation and Data Quality are done.** Decisions made without asking: reconciliation is per period (the
  orders placed in it, matched to their parcels and payments at query time) and **never forces the systems to agree**; an amount that
  differs by ₹1 or less is rounding, not a gap; a cancelled order that was paid counts as a gap only when less than the payment is recorded as
  refunded; data quality looks at everything imported (not a period) and shows the checks that pass too. **Still open:** which of these
  checks you want as alerts (the Alerts screen is next), and whether orders with no email or phone are expected (some stores export without
  contact columns).

- **2026-11-12 (and then)** — **Settings → Business, Integrations and Activity log are done.** Decisions made without asking: the time zone
  may be changed (it re-buckets days on every screen and alters nothing imported) but the currency may not (no exchange rates exist);
  the financial-year month drives *Year to date* and the quarters; Integrations reports honestly that every source is a manual file
  import and asks for no credential; the activity log shows the whole audit trail of the business's people in words, newest first,
  and a download is itself an entry. **Still open:** which platforms you want connected directly (each needs API access and a safe
  place for its credentials), and how long the audit log should be kept.

- **2026-11-12 (and then)** — **Alerts are done.** Decisions made without asking: alerts are thresholds *you* set, none is on by default and none is
  suggested; each looks at the latest days the files cover (not today) so a gap in the files is never read as a collapse; one rule is about how old each
  source's last file is, because every screen here depends on imports; a figure the screen labels Partial or Missing never raises or closes an alert; alerts
  stay inside the app (no email or WhatsApp); a person sees only alerts about dashboards their role holds, and setting a threshold is a new permission held
  by Owner and Admin. **Still open:** which thresholds and numbers you actually want (the boxes show examples only), whether you want alerts sent out of the
  app (that needs a sender and who gets what), and whether stock alerts should share these screens when Inventory arrives.

- **2026-11-12 (and then)** — **Reports are done.** Decisions made without asking: a report is a single Excel workbook of the exports that belong together (the
  daily, marketing, product, shipping and RTO reports from the original list, plus payments, profit and loss and data trust), for the dates chosen in the header;
  a role gets only the sheets it may see and the workbook says which were left out; each report says how far the imported files reach and what is missing; it holds
  summaries, never every order or customer. **Still open:** whether you want any report emailed or scheduled (that needs a sender), an inventory report (now built, as the Inventory report), and whether other sheets should be combined differently.

- **2026-11-13 (and then)** — **Inventory is done.** Decisions made without asking: stock comes from two files, Shopify's Inventory export (a standard format) and Prozo's
  stock report (its columns are a guess, so the mapping step matters); the screens use the single most recent count, never both added; a stock file with no
  date is dated the day it was imported; "days of cover" is what can be sold divided by the daily sales over the latest 30 days the orders cover (never "today");
  a SKU that sells and appears in no stock file is shown as having no stock figure, not as zero; incoming stock is shown but never counted as available or used in a
  projection; projected stockout dates are labelled ESTIMATED and assume the recent pace carries on; until you set your own limits, 14 and 90 days sort the SKUs
  into the lists and nothing alerts. **Still open:** the real column names of Prozo's stock report (send one and the importer is checked against it), whether
  Shopify's Inventory export is kept in step with Prozo's count or is a separate record, what limits (days of cover) you want, whether returned (RTO) goods go
  back into sellable stock (it changes the count, not the app), and whether you want reorder quantities (they need lead times and minimum orders).

## Confirmed Systems in Use

| Function | System | Notes |
|---|---|---|
| Commerce/storefront | Shopify | Primary order/product data source |
| Paid marketing | Meta Ads, Google Ads | Per original brief |
| Fulfillment (warehousing + shipping/courier) | **Prozo** | Single 3PL for both — expect overlapping/shared export data |
| Payment gateway | **PayU** | |

## Data Sources Catalog

None received yet. This table will be filled in as files arrive — one row per file, not per
source type (the same source will produce many files over time).

| # | Source | File Name | Uploaded | Date Range | Rows | Key Columns | Data Quality Notes | Status |
|---|--------|-----------|----------|------------|------|--------------|---------------------|--------|
| — | — | — | — | — | — | — | — | Awaiting first upload |

## Open Questions Log

Grouped per the project's own discovery-question grouping. Only the highest-priority group is
asked first; later groups get asked once earlier ones are answered and/or real files make them
moot (a real Shopify export answers half the "Orders" group on its own, for instance).

### 1. Business — ASKED 2026-09-18
- Brand / product category confirmation (working guess from account email domain
  `luxoroffice.com`: **Luxor Office** — stationery / writing instruments / office supplies,
  India — needs explicit confirmation, not to be treated as fact until confirmed)
- Market(s) served / currency (working assumption: India, INR — prompt uses ₹ throughout)
- COD vs Prepaid order mix
- Approximate monthly order volume

### 2. Operations (fulfillment/payment systems) — ASKED + ANSWERED 2026-09-18
- Warehouse/fulfillment: **Prozo** (3PL — handles both warehousing and shipping/courier).
  Inventory and shipping exports likely come from the same platform.
- Payment gateway: **PayU**.
- Import mapping templates to prepare once real files arrive: `PROZO_INVENTORY_EXPORT_V1`,
  `PROZO_SHIPMENT_EXPORT_V1`, `PAYU_TRANSACTION_EXPORT_V1` (exact column layout unknown until a
  real export is seen — not assumed).

### 3–15. Revenue, Orders, Products, Marketing, Shipping-detail, Returns/RTO, Customers,
Profitability, Attribution, Forecasting, Dashboard preferences, Future integrations
— **DEFERRED to real files rather than asked abstractly.** These are schema/behavior questions
that a real Shopify/Prozo/PayU/Meta/Google export answers more reliably than a multiple-choice
question would. Will ask a targeted follow-up only for whatever a real file leaves genuinely
ambiguous (e.g. "this column is empty for 40% of rows — is that expected or a partial export?").

## Guardrails (carried from the project brief — apply to every future session, not just this one)

- Never present mock/sample data as real. If real data is missing, show "No data available," not
  an invented number.
- Every important metric carries a data-confidence tag: `ACTUAL / CALCULATED / ESTIMATED /
  PARTIAL / MISSING`. State which costs are included vs missing whenever contribution
  margin/profit is shown.
- Never silently reconcile discrepancies between Shopify orders, payment transactions, shipping
  records, and marketing-reported conversions. Surface the gap explicitly (e.g. Shopify 10,000
  orders vs Shipping 9,700 shipments vs Payment 9,850 successful — show all three, don't force
  them to match).
- Use stable IDs for all joins — Shopify Order ID, SKU/Variant ID, Transaction ID, AWB/Shipment
  ID, Campaign/Ad Set/Ad ID. Never join on product name or customer name.
- Raw imported files/rows are preserved untouched in a raw layer, separate from normalized
  tables. Every import is traceable to an Import ID and reversible (rollback) without touching
  unrelated data.
- No automatic business actions — no pausing ads, changing prices, placing POs, or cancelling
  campaigns. The system surfaces alerts/trends/anomalies only; a human decides.
- Insight language stays factual ("Revenue decreased 12% vs previous period"), never causal
  speculation ("Meta caused the decline") unless the data actually demonstrates it.
- CAC (unique customers acquired) and Cost-per-Purchase (orders, including repeat) are tracked as
  distinct metrics — never conflated.

## Proposed Core Entities (draft — full ERD comes after discovery, see roadmap.md)

`customers, orders, order_items, products, product_variants, transactions, refunds, payments,
shipments, delivery_events, returns, rto, ndr, inventory, inventory_movements, warehouses,
marketing_channels, campaigns, ad_sets, ads, ad_metrics, daily_business_metrics, cost_master,
expenses, attribution, exchange_rates, data_imports, data_sources, data_mappings, alerts,
users, roles, settings, audit_log`

Additions beyond the brief's own list, pending confirmation they're needed: `exchange_rates`
(multi-currency support per architecture requirement), `cost_master` as its own configurable
table rather than folded into products (COGS/shipping/gateway/COD fee assumptions change by
date, SKU, and channel independently — see brief section 36), `roles` + `audit_log` as first-class
tables for the role-based access + audit-log requirements (sections 48–49).

## Tech Stack (proposed, Phase 1)

React + TypeScript + Tailwind (frontend), Node.js/TypeScript (backend), PostgreSQL + Prisma
(data layer), a React charting library (candidate: Recharts or Tremor) for charts. This matches
the brief's own preference (section 55) and there's no reason yet to deviate. Will be formally
confirmed at the database-architecture step (roadmap STEP 6) once data volume/shape is known from
real files.
