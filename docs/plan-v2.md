# Plan v2: brands, a new look, and live connections (2026-11-14)

Three things were asked for: a **new UI/UX design**, a way to **switch between brands** in the dashboard, and **every platform connected by API**. This is the plan for all three, in the order they should be built, with what each one needs from the owner. **Status (2026-11-14): step 1, brands, is built** (roadmap row 29); the rest is not started. The owner chose: a separate store per brand, run on this PC for now, and brands first, then the new look, then the APIs. Status of everything already built is in [roadmap.md](./roadmap.md).

## In one page

| Step | What you get | Size | Needs from you |
|---|---|---|---|
| **1. Brands (built)** | A brand switcher at the top-left. One sign-in; each brand has its own data, team, costs, alerts, imports and connections. "Add a brand" for Owners. | Medium | How the brands are set up (see question 1) |
| **2. New look** | A calmer first screen, one place that says how fresh every source is, one tray for data warnings instead of five banners, a setup checklist for each brand, search, a phone layout that works. | Medium, then polish screen by screen | Nothing |
| **3. Connections foundation** | One **Connections** screen (API and file in one place), a safe place for keys, a scheduler, "Sync now", a log of every sync, exact undo of any sync. | Medium | Nothing |
| **4. Shopify** | Orders, refunds, products and costs, stock: minutes behind the store. | Medium | A Shopify app key for each store |
| **5. Meta Ads** | Spend and results per campaign per day, refreshed hourly. | Medium | A Meta access token for each ad account |
| **6. PayU** | Payments, refunds and payouts without exporting a report. | Medium | PayU key and salt |
| **7. Google Ads** | Spend and conversions per campaign per day. | Medium | A Google Ads developer token (**apply now**, approval takes days) |
| **8. Prozo** | Shipments and stock. | Small once we have access | Prozo API access (**ask them now**: their site says keys and docs are given on request) |
| **9. Always-on hosting** | True real time and a dashboard the whole team can open without your PC. | Decision | Where to host it (see question 2) |

Recommended order: 1, then 2 and 3 alongside each other, then 4 to 8 one at a time, 9 whenever you want real time or team access. Brands come first because every connection belongs to a brand.

---

## 1. Several brands: how "switch mode" works

### What you will see

- **Top-left of every screen: the brand switcher**, where the business name is today. It shows the current brand's name and a colour chip. Click it to see your brands, pick one, and the whole dashboard (every screen, download, alert, import, team list) becomes that brand. Your date range stays.
- **You always know which brand you are in**: the brand's colour chip is beside the name, the page title says it, downloads and reports already carry the brand name in the file and its name.
- **Owners get "Add a brand"** in the switcher: a name, time zone and financial-year month, and the brand starts empty with the standard roles. The person who adds it is its Owner.
- **One sign-in, one two-step code, different roles per brand**: you can be Owner of one brand and Analyst of another, and a colleague can be added to only the brands they should see. Settings → Users is per brand.
- **Later, "All brands"**: a read-only roll-up (revenue, ad spend, MER, profit side by side, one row per brand). It is a separate step because brands in different time zones or with different cost rules need care to add up honestly.

### What stays separate per brand

Orders, customers, products, imports (and their undo), costs and expenses, stock, alert thresholds and alerts, team and roles, and every connection and its keys. Nothing is shared by accident: the screens only ever read one brand.

### How it is built (no rewrite)

Everything already belongs to one business (`business_id`), and the whole app asks "who is the signed-in person and which business" in one place. So a brand is simply a business, and switching changes the answer to that one question:

1. **Memberships**: a person can belong to several businesses. Roles are given per brand (today they are given to the person). Existing accounts become members of their current business, so nothing changes for anyone on day one.
2. **Active brand**: remembered in a cookie that is checked against the person's memberships on every request (a forged value changes nothing), then used as the business for that request. The ~200 places that read `user.businessId` keep working without edits.
3. **Switcher and "Add a brand"** in the header, plus "add an existing person to this brand" in Users (today an email already used elsewhere is refused).
4. **Team screens** (Users, Roles, Team setup, Activity, Access overview) list a brand's members instead of "users of the business": about a dozen queries in `lib/access`.
5. **Two-step**: if any of your brands requires it, you must have it.
6. The import worker and the alert timer already work business by business.

Safety net: an additive migration with the automatic data copy the launcher already makes, and database tests that put two brands side by side: a person in one brand cannot see the other even with a forged cookie; switching shows only that brand's counts; roles differ per brand; downloads, alerts and imports never cross.

**Question 1 (decides the shape):** are your brands **separate Shopify stores with their own ad accounts** (for example one store per brand), or **one store that sells several brands**? The first is what this design does. The second needs "brand" as a filter inside one business (by product vendor or SKU prefix) so one store's orders are split into brands; it can be added on top of the first.

---

## 2. New UI/UX design

### What is wrong today (from the real screens)

1. **The first screen is crowded with notices before any figure**: a two-step note, a sample-data banner and three "Partial period" cards each take a full row. Everything is honest, but it buries the numbers.
2. **Every figure has the same weight.** Eight identical tiles do not say which three matter today.
3. **Where data comes from is hidden.** How fresh each source is lives on one screen; people discover a gap only after reading a number.
4. **Import and Integrations are two places** for one idea ("where does my data come from?").
5. **No guidance for a new brand**: an empty brand shows empty tables instead of what to do next.
6. **Long pages, no loading states**: pages take a second or two to fill and show nothing meanwhile.
7. **No quick way to move**: 40 screens, found only through the sidebar.

### The new layout

- **Header**: brand switcher (left) · date range and comparison (as now) · **data freshness pill** ("Shopify 2 min ago · Meta 1 h · PayU 1 d", amber when something is old; click opens Connections) · **search** (Ctrl+K: a screen, a SKU, an order number) · account menu.
- **One "Data health" tray** replaces the stacked banners. A single line ("3 sources partial for this period · sample data loaded · two-step off") that opens into the same honest explanations, most serious first. Nothing is hidden; it just stops pushing the figures down the page.
- **Overview v2**: four headline figures on top (net revenue, contribution, MER, RTO rate) with a small trend and the change; then **Needs attention** (open alerts and data gaps, at most five, each one click from its fix); then one band per stage of the business: **Sell → Market → Ship → Cash**, four figures and one chart each, every one a link into its screen.
- **Navigation regrouped by job**: Monitor (Overview, Alerts) · Sell · Market · Fulfil (Operations, Inventory) · Money (Payments, Profitability) · **Data (Connections, Imports, Reconciliation, Data quality)** · Reports · Settings. Connections merges Import Center and Integrations: each source shows API or file, last sync, what it covers, and Sync now.
- **Setup checklist per brand** (also the empty state): Orders → Ads → Shipping → Payments → Costs → Stock, a progress ring on Overview until done, each step a button that does it.
- **Tables**: sticky header, choose columns, saved views, comfortable or compact density, a download on every one (as now).
- **Loading and empty states** on every screen: a skeleton while it loads, and an empty state that says what to do.
- **Phone**: bottom bar of four (Overview, Alerts, Sell, More), the switcher and freshness pill kept, tables become cards (already true for Activity; extended).
- **Kept as is, on purpose**: the colour tokens and dark/light themes, status always shown as icon plus words (never colour alone), honest labels (Actual, Calculated, Estimated, Partial, Missing), "never fake numbers".

### How it is built

In steps that each ship and are checked in a browser (desktop, phone, dark and light), not a big-bang redesign: **(a)** header with switcher, freshness pill, search and the Data health tray; **(b)** navigation regroup and the setup checklist; **(c)** Overview v2; **(d)** table and skeleton upgrades; **(e)** Connections screen (with step 3); **(f)** the remaining screens one group at a time in order of use (Sell, Market, Fulfil, Money, Data). A preview of the layout is in the chat that accompanied this plan.

---

## 3. Connecting every platform by API

### Honest answer on "real time"

A connection can only be as live as its source allows, and as the place the app runs allows:

| Source | How fresh it can be | Why |
|---|---|---|
| Shopify | Seconds with webhooks; every 5 minutes by polling | Webhooks need the app reachable from the internet |
| Meta Ads | About hourly | Meta restates recent days for up to a month, so the last few days of ad figures are always provisional (shown as such) |
| Google Ads | Every few hours | Conversions arrive late; also provisional for recent days |
| PayU | Payments hourly, payouts daily | Settlements happen daily |
| Prozo | Hourly, if Prozo gives API access | Unconfirmed |

**Where the app runs matters.** On your PC it can poll (the catch-up after the PC was off is automatic, nothing is lost) but it cannot receive webhooks, and it is asleep when the PC is. For seconds-level Shopify and a dashboard your team can open any time, the app has to run on an always-on server (step 9). The plan: build polling first (works today on the PC), add webhooks when it is hosted.

### One engine for all five

The important design choice: **an API sync is an automated import.** The connector fetches from the platform and hands rows to the same pipeline files already go through, so every guarantee carries over: the raw rows are kept, duplicates are never loaded twice, every sync can be undone exactly, coverage and "partial period" labels keep working, and the importers' existing rules and tests apply. Nothing writes to the tables behind the pipeline's back.

- **Connection** (per brand, per source): status (connected, error, needs new key, paused), the account it points at (shop, ad account), last sync, last success, last error, a cursor so it resumes where it stopped.
- **Keys** are typed into **Settings → Connections**, stored **encrypted** (the same AES-256-GCM vault two-step already uses), never shown again, never in a log or in chat. Replace and remove are audit-logged. Only Owners and Admins can touch them. Read-only access wherever the platform allows it.
- **Scheduler** in the worker you already have: each connection has its own interval, backs off on errors and rate limits, and never overlaps itself. **Sync now** and **Fetch the last N days** buttons, with a visible log.
- **First connection** backfills history in chunks (resumable). Shopify only returns the last 60 days of orders by default; older history needs the `read_all_orders` access, so older orders can come from the export you already imported and the API takes over from there.
- **Proof before trust**: for each source I run the API sync and the file import for the same days and compare (counts, revenue, spend, fees). You already have a real Shopify export imported, so Shopify can be checked against real data on day one.

### Per source: what is needed and what is pulled

Facts marked *(confirm at build)* come from public pages and must be checked against each platform's documentation and your account before relying on them. Nothing can be tested against your real accounts until you create the keys.

**Shopify** (your store `luxorcrayola.com` is connected in this session's tools, so the account is there)
- You create an app for your own store and give it read-only access to orders, products, inventory, customers and locations. Shopify now steers single-store apps to its **Dev Dashboard** *(confirm at build how the token is issued)*.
- Pulls: orders with lines, discounts and refunds; products and variants (Shopify keeps a **cost per item**, so Cost Master could fill itself); stock per location; customers. Webhooks (when hosted): orders, refunds, inventory.

**Meta Ads**
- You create a **system user** in Business Manager with read access to the ad accounts and generate a long-lived token; I need the ad account IDs.
- Pulls: campaign, ad set and ad level insights per day (spend, impressions, clicks, purchases, purchase value). Large histories use Meta's asynchronous reports. *(confirm limits and token lifetime at build)*

**Google Ads**
- The slow one: a **developer token** from a manager account (apply now; approval can take days), an OAuth client, a one-time consent, the customer ID. *(confirm the current process at build)*
- Pulls: campaign performance per day through the Google Ads query language. If the token is refused or delayed, the fallback is the file import you have today.

**PayU**
- Merchant key and salt (powerful keys: stored encrypted, used only for the read calls). *(confirm at build)*
- Pulls: transaction details, refunds and settlement details by date range. PayU's public pages list transaction-detail and settlement-detail range APIs and a webhook feature; which version is current for new accounts has to be checked with PayU.

**Prozo**
- Their site says API keys, documentation and a sandbox are given **on request during onboarding**; it describes shipment creation, tracking and COD remittance, and says nothing public about stock. I can draft the request email for you to send. Until they confirm what the API returns, Prozo stays on file import, and stock may have to as well.

### Safety

Least privilege (read-only wherever possible), keys encrypted at rest and never returned to the browser, secrets kept out of logs, every key change audit-logged, a connection that fails says so on the Connections screen and in Data health instead of quietly going stale, and an API figure is always labelled with when it was synced and from where.

---

## 4. Build order

| # | Milestone | Depends on |
|---|---|---|
| 1 | **Brands**: memberships, active brand, switcher, add a brand, team screens per brand, two-brand isolation tests | none |
| 2 | **Shell v2**: header (switcher, freshness pill, search), Data health tray, navigation regroup, setup checklist | 1 for the switcher |
| 3 | **Overview v2** and skeleton/empty states | 2 |
| 4 | **Connections foundation**: model, vault, scheduler, API-origin imports, Connections screen, tests against fake platform servers | 1 |
| 5 | **Shopify connector** (polling), checked against your real export | 4, your app key |
| 6 | **Meta connector** | 4, your token |
| 7 | **PayU connector** | 4, your key and salt |
| 8 | **Google Ads connector** | 4, your developer token |
| 9 | **Prozo connector** | 4, their access |
| 10 | **Screen-by-screen polish** (Sell, Market, Fulfil, Money, Data) | 2 and 3 |
| 11 | **Hosting** and Shopify webhooks | your decision |
| 12 | **All brands** roll-up | 1 |

Each milestone is committed on its own, with unit tests and database tests, and checked in a browser as several roles, as before.

**Status (2026-11-14):** 1 (brands) is done. 4 (foundation), 5 (Shopify) and 6 (Meta) are built and tested against pretend servers and Shopify's schema, **but no real key has been tried**, so the first real read is still a check to do. 2, 3 and 7 to 12 are not started.

## 5. What to start on your side now (nothing needs to wait for me)

1. **Google Ads developer token**: apply from your Google Ads manager account (approval is the slowest step).
2. **Prozo**: ask them for API credentials, documentation and a sandbox, and whether the API returns stock.
3. **Shopify**: for each store, decide who will create the app (the store owner). I will write click-by-click steps for the exact screens when we reach step 5.
4. **Meta**: confirm you can create a system user in Business Manager and which ad accounts belong to which brand.
5. List your **brands**, and for each: its store, ad accounts, and whether it has its own Prozo and PayU accounts.

## 6. Decisions

1. **Brand structure**: one store per brand (default), or several brands in one store (or both)?
2. **Real time**: near-real-time on your PC now, with hosting later (default), or host it first?
3. **Sign-in**: one sign-in that switches between brands (default), or a separate sign-in per brand?
4. **Roll-up**: build "All brands" after the connections (default), or earlier?
5. **Currency**: every brand in INR (default; the app is single-currency today).
