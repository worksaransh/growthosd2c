# How to connect every app to the Command Center

There are two ways data gets in. **Files work for every platform. A key the app reads by itself works today for Shopify and Meta Ads** (Settings → Connections); the keys of Google Ads, PayU and Prozo can be saved there too, but those three are still imported as files until their connections are built. Part B is the step-by-step for each key.

Nothing is ever read from a platform without you: you either export a report and import it, or you create a read-only key on the platform and paste it into the app. No password or key goes in chat, ever.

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

## Part B. Connect directly by key (Shopify and Meta work now)

### How it works in the app

1. Open the brand, then **Settings → Connections** (Owners and Admins). There is one card per platform.
2. **Add key**: enter the account (the store address, the ad account number) and the key, then **Check and save**. The app first tries the key with the platform and keeps it **only if it works**, so a typing mistake is caught on the spot. The key is then sealed in this app's database and **never shown again**; the screen only shows its last four characters.
3. Within a minute the background importer reads the platform, then again as often as you choose (new connections start at **every 30 minutes for Shopify and every hour for Meta**; the list goes from 15 minutes to once a day). **Read now** reads on request, **Read everything now** does every card, **Test key** checks the key again, **Replace key** swaps it, **Remove** deletes it (what was already imported stays).
4. Each read is an **ordinary import**: it appears in **Data → Import History** as "API sync - Shopify orders - ...", is checked like a file, never counts a record twice, and **Roll back** undoes it exactly.
5. If a key stops working (revoked, a permission removed, the platform down) the card turns to **Needs a look** and says why in plain words; the app waits longer between tries (up to six hours) instead of hammering the platform, and goes back to normal once a read works.
6. **What each platform gives:** *Shopify*: orders (new and changed since the last read), product costs (once a day) and stock by location (every six hours). *Meta Ads*: campaign spend, impressions, reach, link clicks, purchases and purchase value for every day; the last three days are read again each time because Meta restates recent days.
7. **It only reads while the app is running.** If the computer is off, nothing is read; when you open the app it catches up from where it stopped (Shopify by what changed since the last read, Meta by day). See "Run it anytime" in the README for the shortcut and start-with-Windows.

Keys are one per brand: the same store or ad account in two brands is two separate connections.

Steps marked *(confirm)* come from public pages and must be checked against the platform's current screens. Menu names change.

### 1. Shopify (one app per store)

An app made in Shopify's **Dev Dashboard** (where Shopify now sends new apps) has a **Client ID** and a **Client secret** and shows no token to copy. That is what the app asks for. It swaps the pair for an access token that lasts 24 hours, keeps the token in memory only (never in the database) and asks for a new one by itself.

1. Open the **Dev Dashboard** (dev.shopify.com/dashboard), then **Apps**, and open your app (or create one for this store).
2. On the app's **Versions** page choose read-only access scopes: `read_orders`, `read_products`, `read_inventory`, `read_locations` (and `read_all_orders` if Shopify offers it: without it Shopify gives only the last 60 days of orders). **Release** the version.
3. Install the app on the store: open the app, choose **Install app** at the top of the **Installs** card (or the ⋯ menu on its row in the Apps list), pick the store and approve. The app must have a released version first. A scope added later needs a new version released and approved on the store.
4. Open the app's **Settings** page and copy the **Client ID** and the **Client secret**. Treat the secret like a password.
5. In the app: **Settings → Connections → Shopify → Add key**. **Shop address** is the store's own `.myshopify.com` address, not the website's domain (for Luxor's Crayola store: `crayolaindia.myshopify.com`). Fill in **Client ID** and **Client secret**, leave **Admin API access token** empty, then **Check and save**.
6. If you see "shop_not_permitted", the app and the store are not in the same Shopify organization (Shopify only allows this kind of key inside one organization): create the app in the organization that owns the store. If you already have an older custom app's token (it starts with `shpat_`), you can use the **Admin API access token** box instead, with the Client ID and secret empty.
7. The permissions are checked when you save, and any that are missing are named. Live updates (webhooks) need the app reachable from the internet, so they wait for hosting; until then it reads on the schedule you choose.

### 2. Meta Ads (one token for your ad accounts)

*A longer, click-by-click version (with what you should see at each step and what to do if you don't) is in [your-steps.md](./your-steps.md), part 1.*

1. **Meta Business Settings → Users → System users → Add** a system user (for example "Command Center").
2. **Assign assets**: give it access to each brand's ad account (view/read is enough).
3. **Generate token** for that system user with the **ads_read** permission.
4. Note each ad account's number (it looks like `act_1234567890`) and which brand it belongs to.
5. In the app: **Settings → Connections → Meta Ads → Add key**, once per ad account: the number goes in *Ad account number* (digits, with or without `act_`) and the token in *Access token*. A system user's token can be created without an expiry *(confirm on Meta's page)*.

### 3. Google Ads (slowest: start now; keys can be saved, reading is not built yet)

1. Google Ads API access now belongs to a Google Cloud project (developer tokens were retired in September 2026). Follow [google-ads-setup.md](./google-ads-setup.md), Way 2, Step 1.
2. In Google Cloud Console create an **OAuth client** and grant read access to the Google Ads account once (a consent screen).
3. Note the **customer ID** of each brand's ads account (and the manager's ID).
4. The app can keep these keys on the Connections screen now, but it does not read Google Ads yet: keep importing its campaign report as a file until that connection is built.

### 4. PayU

1. In the merchant dashboard find your **merchant key** and **salt** (the API credentials). They are powerful: never share them in chat or email.
2. The app only uses the read calls (transaction details, refunds, settlement details).
3. Ask PayU which API version is current for your account type, and whether webhooks are enabled *(confirm)*. The salt can be saved on the Connections screen now; PayU is not read automatically yet, so keep importing its reports as files.

### 5. Prozo

Prozo's site says API keys, documentation and a sandbox are given **on request**, and it says nothing public about stock. Send this (edit freely):

> Hello, we use Prozo for warehousing and shipping for [brand name]. We would like API access to read our own data: shipments and their tracking status, COD remittance, and warehouse stock. Please send API credentials, the documentation, a sandbox, and tell us whether stock is available through the API and how often data can be fetched. Thank you.

Until they confirm what the API returns, Prozo stays on file import.

### Rules for every key

- Read-only wherever the platform allows it; one key per brand.
- Never pasted in chat, a message or an email. Only into the app's Connections screen.
- If a key leaks or someone leaves, delete it on the platform, then paste a new one in the app.
- A connection that fails says so on the Connections screen (**Needs a look**, with the reason). It never quietly goes stale. (The Data health tray comes with the new look.)
- Replacing a key never needs a new connection: **Replace key** on the card keeps the account and its history.
- Everything done on the Connections screen (a key saved or replaced, a schedule changed, a read asked for, a connection removed) is in **Settings → Activity log**, without the key.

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
