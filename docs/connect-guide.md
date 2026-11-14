# How to connect every app to the Command Center

There are two ways data gets in. **Files work today. Direct API connections are planned** (step 3 of [plan-v2.md](./plan-v2.md)); part B below says what you will need to hand over when we build them, so you can start asking for access now.

Nothing is ever read from a platform without you: today you export a report and import it; later you create a key and paste it into the app. No password or key goes in chat, ever.

---

## Part A. Connect with files (works now)

### The same five steps for every file

1. **Pick the brand** in the switcher (top-left). Each brand has its own store, so each brand gets its own files.
2. **Data → Import Center.** Pick the source (Shopify, Meta Ads, Google Ads, Prozo, PayU) and the report.
3. **Upload** the file (CSV or Excel). The app looks at it and matches the columns by itself. If a column is wrong, fix it in the **Check the columns** step. That step is the safety net for any export whose column names differ.
4. **Review.** It shows how many rows are ready, rejected (with the reason and a downloadable list) or skipped. Choose *Update it* (default) or *Leave it alone* for records that already exist, then **Import**.
5. **Check the result** on the screens. Wrong file or wrong dates? **Data → Import History → Roll back** puts everything back exactly as it was.

Good to know:

- The same file or the same rows twice are safe: nothing is counted twice.
- Don't open a file in Excel and save it before importing. Excel damages long numbers (order numbers, AWBs, PayU ids) and turns them into 1.2E+12; the app refuses those rows and tells you. Import the downloaded CSV as it is.
- Want to practise first? Most import screens have a **Download a sample file** link on the upload step. Their names start with `SAMPLE-` and everything made from them is labelled sample data until you roll it back.
- If a screen says **Partial period**, the files you imported don't cover every day you chose. It names the missing days. Import those days and the notice goes.

### Which files, where from, what they fill

| # | Source | Report to export | Fills |
|---|---|---|---|
| 1 | **Shopify** | Orders | Revenue, Orders, Customers, Products, the Overview |
| 2 | **Shopify** | Products (with *Cost per item*) | Product costs in Cost Master, and so Profitability |
| 3 | **Meta Ads** | Campaign, ad set or ad performance, **by Day** | Meta Ads, Channel Performance, MER and CAC |
| 4 | **Google Ads** | Campaign performance, **by Day** | Google Ads, Channel Performance, MER and CAC |
| 5 | **Prozo** | Shipments | Shipping, Delivery, RTO, NDR, Returns |
| 6 | **PayU** | Transactions, Refunds, Settlement | Payments (all four screens), Reconciliation |
| 7 | **Prozo** or **Shopify** | Stock (Prozo) or Inventory (Shopify) | Inventory (all four screens) and the stock alerts |

Import in this order the first time: Shopify orders, then Shopify products, then the ads, then Prozo and PayU, then stock. Anything can come later, and each screen only needs its own files. After that, import the newest days whenever you want fresh figures (daily or weekly is fine).

### Shopify

- **Orders:** Shopify admin → **Orders → Export**. Choose the dates (or all orders) and **CSV for Excel, numbers or other spreadsheet programs** or *plain CSV*. Import as *Shopify → Orders*. One row per line item is normal; the app groups them by order.
- **Products (costs):** **Products → Export**, all products, CSV. The **Cost per item** column only has values if you entered costs in Shopify. Import as *Shopify → Products*. Each SKU's cost goes into Cost Master; a later file with a different cost starts a new period from the day you import it and never changes older orders.
- **Inventory:** **Products → Inventory → Export**. Import as *Shopify → Inventory*. Variants written "not stocked" are skipped on purpose (they say nothing about stock).
- Must contain: an order number and item quantity (orders); a SKU and an *Available* quantity (inventory).

### Meta Ads

- **Ads Manager**: set the dates, then **Breakdown → By time → Day**, pick the level (campaigns, ad sets or ads) and **Reports/Export → Export table data**, as CSV or Excel. Import as *Meta Ads → Campaign / Ad set / Ad performance*.
- **The Day breakdown is required.** A row that covers a whole date range can't be spread over days honestly, so it is rejected with instructions, never guessed.
- Include at least: campaign name, amount spent, impressions, link clicks, purchases and purchase value. Extra breakdowns (age, placement) are fine: rows for the same day are added together.

### Google Ads

- **Campaigns** → set the dates → **Segment → Time → Day** → **Download → CSV** (or Excel). Import as *Google Ads → Campaign performance*. Title lines above the header and the "Total" row below are skipped.
- Not built yet: keyword, search-term and Shopping / Performance Max reports.

### Prozo (shipping and warehouse)

- **Shipments:** the shipments (parcels) report from Prozo's portal, with dates. Import as *Prozo → Shipments*. Must contain the **AWB** (tracking number) and the **status**; courier, dates, charges and cash on delivery are used when present.
- **Stock:** the warehouse stock report. Import as *Prozo → Stock*. Must contain the **SKU** and the **total quantity**. A column called Snapshot Date / Stock as of dates the count; without one, it is dated the day you import it. A count dated in the future is refused.
- Prozo's column names are a best guess until we see a real file. If the first import maps something wrongly, fix it in the mapping step and tell me; the importer will be corrected.

### PayU

- From the merchant dashboard's reports: **Transactions**, **Refunds** and **Settlement** (payouts to your bank), each with a date range, as CSV. Import each as *PayU → Transactions / Refunds / Settlement*.
- Must contain: date, amount and status (transactions); refund amount and date (refunds); settlement reference (UTR), settlement date and net amount (settlements).
- Same note as Prozo: columns are a best guess until a real file is checked.

### Costs and expenses that no platform sends

Product cost can come from Shopify's products file, or be typed in **Profitability → Cost Master**, which also holds packaging, warehouse, other per-order costs and fixed expenses (rent, salaries). Margins and the P&L are only as complete as these. A margin with no cost behind it is shown as missing, never as 100%.

### Per-brand checklist

For each brand, switch to it and tick off:

| | Brand: ____________ |
|---|---|
| Shopify orders | ☐ |
| Shopify products (costs) | ☐ |
| Meta Ads (by day) | ☐ |
| Google Ads (by day) | ☐ |
| Prozo shipments | ☐ |
| PayU transactions, refunds, settlement | ☐ |
| Stock (Prozo or Shopify) | ☐ |
| Costs and expenses in Cost Master | ☐ |
| Alert thresholds (Alerts) | ☐ |
| Team added (Settings → Users) | ☐ |

The Overview shows this as a setup checklist for a brand that has nothing yet.

---

## Part B. Connect directly by API (planned: what to prepare now)

Not built yet. Each connection will be a screen in **Settings → Connections** where an Owner pastes the key once; it is stored encrypted, never shown again, and used only to read. Each **brand** has its own connections (its own store, ad accounts, PayU and Prozo accounts). Details of how it will work are in [plan-v2.md](./plan-v2.md), section 3.

Steps marked *(confirm)* come from public pages and must be checked against the platform's current screens when we build that connection. Menu names change.

### 1. Shopify (one app per store)

1. In the store's admin, create an app for your own store. Shopify now steers single-store apps to its **Dev Dashboard** *(confirm how the token is issued)*.
2. Give it **read-only** access to: orders, products, inventory, customers, locations. Orders older than 60 days need the extra *read all orders* access.
3. Copy the token it gives you. Keep it private.
4. When we build it: paste it in Settings → Connections for that brand, with the store address (for example `luxorcrayola.com`'s Shopify address).
5. Live updates (webhooks) need the app reachable from the internet, so they wait for hosting. Until then it polls every few minutes.

### 2. Meta Ads (one token for your ad accounts)

1. **Meta Business Settings → Users → System users → Add** a system user (for example "Command Center").
2. **Assign assets**: give it access to each brand's ad account (view/read is enough).
3. **Generate token** for that system user with the **ads_read** permission.
4. Note each ad account's number (it looks like `act_1234567890`) and which brand it belongs to.
5. Paste the token and the account numbers in Settings → Connections *(confirm token lifetime)*.

### 3. Google Ads (slowest: start now)

1. You need a Google Ads **manager account**. In it, open **Tools → API Center** and **apply for a developer token**. Basic access approval can take days.
2. In Google Cloud Console create an **OAuth client** and grant read access to the Google Ads account once (a consent screen).
3. Note the **customer ID** of each brand's ads account (and the manager's ID).
4. If approval is slow or refused, the fallback is today's file import.

### 4. PayU

1. In the merchant dashboard find your **merchant key** and **salt** (the API credentials). They are powerful: never share them in chat or email.
2. The app only uses the read calls (transaction details, refunds, settlement details).
3. Ask PayU which API version is current for your account type, and whether webhooks are enabled *(confirm)*.

### 5. Prozo

Prozo's site says API keys, documentation and a sandbox are given **on request**, and it says nothing public about stock. Send this (edit freely):

> Hello, we use Prozo for warehousing and shipping for [brand name]. We would like API access to read our own data: shipments and their tracking status, COD remittance, and warehouse stock. Please send API credentials, the documentation, a sandbox, and tell us whether stock is available through the API and how often data can be fetched. Thank you.

Until they confirm what the API returns, Prozo stays on file import.

### Rules for every key

- Read-only wherever the platform allows it; one key per brand.
- Never pasted in chat, a message or an email. Only into the app's Connections screen.
- If a key leaks or someone leaves, delete it on the platform, then paste a new one in the app.
- A connection that fails says so on the Connections screen and in the Data health tray. It never quietly goes stale.

---

## If something goes wrong

| What you see | What to do |
|---|---|
| "Check the columns" shows a wrong match | Pick the right column in that step, and tick *Remember this column mapping* |
| Rows rejected for dates | Choose the right day/month order in the import's date setting, or export with ISO dates |
| "This row covers a whole date range" (ads) | Export again with the **Day** breakdown |
| Numbers like 1.2E+12 | Re-export; don't save the CSV from Excel |
| A count dated in the future (stock) | Fix the date column or its day/month order |
| Imported the wrong file | Data → Import History → Roll back |
| The screen says "Partial period" | Import the days it names |
| Nothing opens after a restart | Double-click **D2C Command Center** on the desktop |
| The app asks for a code at sign-in | That is two-step sign-in: type the 6-digit code from your authenticator app |
