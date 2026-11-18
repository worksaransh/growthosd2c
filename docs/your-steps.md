# Your steps: everything that needs you, one click at a time

Updated 2026-11-14. Each part says **why**, then numbered steps, then **what you should see** and what to do if you don't. Menu names on Shopify, Meta and Google change now and then: if a name differs a little, look for the closest one. **Never type or paste a password, token, key or secret into a chat. Only into the app's own screen (Settings, Connections) or the platform's own page.**

Where "Terminal" is mentioned: in the Claude app, open the **Terminal** panel beside the conversation (or open Windows Terminal) in the folder `D:\D2C Growth`. Commands are written in `code` and are typed one line at a time, then Enter.

| # | What | Why | Time |
|---|---|---|---|
| 1 | [Connect Meta Ads](#1-connect-meta-ads-automatic-ad-spend) | ad spend arrives by itself | 20 min |
| 2 | [Record the Crayola check](#2-record-the-crayola-check-so-the-dashboard-says-verified) | the dashboard can say **Verified** | 3 min |
| 3 | [Fix the Parker order lines](#3-restore-the-3-missing-parker-order-lines) | 3 lines, ₹1,618, were dropped | 5 min |
| 4 | [Fix the Parker parcels (Prozo)](#4-fix-the-parker-parcels-prozo-statuses-attempts-and-location) | 82 parcels have the wrong status; NDR is wrong | 10 min |
| 5 | [Check Parker against Shopify's own report](#5-check-parker-against-shopifys-own-report) | the only way to call Parker orders **Verified** | 10 min |
| 6 | [Read Crayola orders older than 60 days](#6-read-crayola-orders-older-than-60-days) | orders before 17 Sep are missing | 15 min |
| 7 | [Keep a backup off this computer](#7-keep-a-backup-off-this-computer) | a copy on the same disk is not safe from a lost disk | 5 min, weekly |
| 8 | [Things I asked you for](#8-things-i-need-from-you-to-go-further) | PayU, Google Ads, Prozo | when you can |

---

## 1. Connect Meta Ads (automatic ad spend)

**Why.** The app can read each day's ad spend, impressions, clicks and purchases from Meta by itself, every hour. Meta needs: an **app** (a small registration, free), a **system user** (a robot login for your business), the **ad account** given to that system user, and a **token** (its password, read-only).

**What you have:** a system user called "D2C growth" (Employee access) with *no assets*. The *Generate token* button is greyed out because it has no app yet.

### A. Create the Meta app (about 5 minutes)

1. Open **developers.facebook.com** in the browser where you are signed in to Facebook (the same login that owns the business).
2. Top right: **My Apps**, then **Create app**. (If it asks to register as a developer, accept: it is free and takes a minute.)
3. **App name:** `D2C Command Center`. **Contact email:** your email. Next.
4. **Use case:** choose **Other**. Next.
5. **App type:** choose **Business**. Next.
6. **Business portfolio:** pick the business that owns your ad account (it is the same one where you made "D2C growth"). Create app. (Meta may ask for your Facebook password: that is Meta's own page, fine.)
7. You land on the app's dashboard. If you see **Add products** or **Use cases**, you do not need to add anything for now.

*If step 6 did not show a Business portfolio:* in the app, go to **App settings → Basic**, scroll to **Business portfolio** (or "Business account"), choose your business, **Save changes**.

### B. Give the ad account to the system user (about 3 minutes)

1. Open **business.facebook.com/settings** (Business Settings) for the same business.
2. Left menu: **Users → System users**.
3. Click **D2C growth** (the screen you showed me).
4. Click **Assign assets**.
5. In the left list choose **Ad accounts**. In the middle, tick your ad account.
6. On the right, under permissions, switch **View performance** on (this is read-only). Do **not** switch on *Manage ad account*.
7. **Save changes**, then **Done**.

*You should see:* the "Assigned assets" tab of D2C growth now lists the ad account (it said *No assets assigned*).

### C. Generate the token (about 2 minutes)

1. Still on **D2C growth**, click **Generate token**. (It should no longer be greyed out. If it still says an app must be part of the portfolio: Business Settings → **Accounts → Apps → Add → Add an app ID**, type the app's ID from step A, then try again.)
2. **Select app:** `D2C Command Center`.
3. **Token expiration:** choose **Never** if it is offered. If not, choose **60 days** and set a reminder to repeat this step.
4. **Permissions:** tick **only `ads_read`**. (If you cannot see it, type `ads` in the search box. Do not tick anything else.)
5. **Generate token.** Meta shows a long text starting with `EAA…`. **Click Copy.** It is shown **once**: if you close the window you must generate a new one.
6. Do **not** paste it into chat, email or a file.

### D. Find your ad account number

1. Business Settings → **Accounts → Ad accounts**.
2. Click your ad account. The **ID** is a number such as `1234567890` (digits only). That is the account number. (It is **not** the 6159… number on the system user: that one belongs to the robot.)

### E. Put it into the app

1. Open the app, make sure the right brand is selected (top left).
2. **Settings → Connections → Meta Ads → Add key.**
3. **Ad account number:** the digits from D (an `act_` in front is fine).
4. **Access token:** paste the token from C.
5. Leave "Read automatically" ticked (every hour). **Check and save.**

*You should see:* "Key saved. Connected to the ad account <name> (INR)." and within a minute the card shows **Working** with "Last read".

*If you see:*
- "**Meta refused the key (400/401/403)**": the token is wrong or lacks `ads_read`. Generate a new one (C) and tick `ads_read`.
- "**This ad account is billed in USD**": the app only handles rupees and will not read it.
- "**Meta says that address or account doesn't exist**": the number is wrong (see D).
- Anything else: copy the text of the message (never the token) and send it to me.

---

## 2. Record the Crayola check (so the dashboard says Verified)

**Why.** I compared the Crayola orders with Shopify's own report and they agree to the paisa. The dashboard only says **Verified** when a person records a comparison. This takes three minutes and uses the figures I got from Shopify.

1. Open the app and switch to the brand **LUXOR CRAYOLA** (top left).
2. **Data → Source check.**
3. **First day:** 17-09-2026. **Last day:** 13-11-2026.
4. Fill in: **Orders** `144`, **Total sales** `107159.20`, **Shipping charges** `11629`, **Taxes** `16331.25`, **Returns** `0`.
5. **Compare and save.**

*You should see:* four rows, all **Verified**. Then open **Orders** with the dates set to exactly 17 Sep to 13 Nov (date range, Custom) and you will see "Verified against Shopify's own report" and the "Orders placed" tile marked Verified.

*If you see "The imported orders don't cover the whole period":* the app holds orders only from a later day; choose the first day it names. *If a row says Mismatch:* the orders changed since I compared (new orders cannot change a past period, but an import or edit can). Tell me which row.

---

## 3. Restore the 3 missing Parker order lines

**Why.** The importer used to drop a second line of the same item in one order. Three lines (₹1,618, 3 units) of Parker's orders were lost. Your file is fine; importing it again with **Update it** puts them back. This is safe: it only rewrites the orders whose lines changed, and it can be undone from Import History.

**You need** the original file `orders_export_1.csv` that you exported from the Parker Shopify store (Orders → Export). If you no longer have it, tell me: a copy is stored in the app's `uploads` folder and I can import from it.

1. Switch to the brand **Luxor parker**.
2. **Data → Import Center.**
3. Choose the source **Shopify**, the report **Orders**.
4. Upload `orders_export_1.csv` (drag it in, or choose it).
5. The app checks the file. On the **Review** step you should see the file listed as already imported; that is fine. Choose **Update it** (not "Leave it alone").
6. Click **Import**.
7. Wait for "Complete".

*You should see:* a result like "0 new, 3 updated" (the three orders `#1843`, `#1536`, `#1259`; others are unchanged and counted as skipped). Check: **Products** or **Revenue** for the full period: gross revenue is ₹1,618 higher than before.

---

## 4. Fix the Parker parcels (Prozo statuses, attempts and location)

**Why.** Three things were wrong in the stored Prozo parcels (found by checking your real file):

- 79 parcels that were **failed deliveries or still out for delivery** were stored as **delivered**, and 3 parcels returning to origin as "in transit". The delivery rate looked 88.1%; it is **87.0%** and RTO is **13.0%** (not 11.9%).
- "Total Attempts" (which counts the delivering attempt too) was read as *failed* attempts, so the NDR screen said **87.6%** of parcels had failed delivery. It will now show only parcels that really failed.
- "Pickup State / City / Pincode" (your warehouse in Haryana) was read as where parcels were going, so every parcel said Haryana.

The fix is already in the app. The old parcels are corrected by **undoing that one import (exact undo) and importing the same file again**. Nothing else is touched.

**You need** the original Prozo shipments file (`MIS_FWD_…csv`). If you no longer have it, tell me.

### A. Undo the old import

1. Switch to the brand **Luxor parker**.
2. **Data → Import History.**
3. Find the line with the file name starting **`MIS_FWD_`** (Prozo, Shipments, 1,320 rows, 13 Nov).
4. Open it and click **Roll back**. Confirm.

*You should see:* its status change to "Rolled back". The Operations screens now show nothing for Prozo until step B.

### B. Import it again

1. **Data → Import Center.** Source **Prozo**, report **Shipments**. Upload the same `MIS_FWD_…csv`.
2. **Check the columns** step. Look at these rows and make sure:
   - **Delivery state, Delivery city, Delivery pincode:** *not imported* (empty). If one shows "Pickup State/City/Pincode", set it to **Don't import**.
   - **Total delivery attempts:** `Total Attempts`.
   - **Failed delivery attempts:** *not imported* (empty).
   - **Shipment status:** `Status`; **Pickup date:** `Pickup Date`; **Delivered date:** `Delivery Date`.
   - Tick **Remember this column mapping** and continue.
3. Review, then **Import**.

*You should see:* 1,320 parcels, 0 rejected. Open **Operations → Shipping / Delivery / RTO / NDR**: delivered about 934, RTO about 140, **NDR 40**, in transit about 196. (Exact numbers will move as new parcels arrive.)

### C. Add the NDR reasons

1. **Data → Import Center.** Source **Prozo**, report **NDR report**.
2. Upload `NDR_Initiated_2026-11-12.xlsx` (the NDR file). Continue through the steps and click **Import**. It is allowed to be imported again: the earlier copy was only stored, not used.

*You should see:* "32 rows, N updated". Open **Operations → NDR**: the reasons chart now lists the courier's reasons for those parcels (19 of the 32 rows have no reason; those show as "No reason given").

---

## 5. Check Parker against Shopify's own report

**Why.** Parker's orders match the file you exported (I checked), but nobody has compared them with Shopify's own report from the **Parker store**. I cannot read that store from here, so you copy five numbers and the dashboard does the comparison.

1. In the **Parker** Shopify admin: **Analytics → Reports**. Open **Sales over time** (under Sales).
2. Set the dates: the **first order day** of the data in the app to a **finished** day. Use a whole month, for example 1 Oct 2026 to 31 Oct 2026. (Choose a period whose orders are all imported: Parker's imported orders run 13 Jun to 5 Nov 2026.) Remove any filters and make sure the report is by **day**.
3. Find the **totals** row/figure for the columns: **Orders**, **Total sales**, **Shipping charges**, **Taxes**, **Returns**. (If a column is missing, click **Customize** / the column picker and add it.)
4. In the app switch to **Luxor parker**, **Data → Source check**.
5. Enter the same first and last day, then the five numbers exactly as Shopify shows them (₹ and commas are fine). **Compare and save.**

*You should see:* **Verified** on all four, or **Mismatch** with the size of each difference and what usually causes it. Send me the screen if anything is a Mismatch and we will find why: that is exactly what this tool is for.

Tip: do one month first, then the other months, so a mismatch points at a month.

---

## 6. Read Crayola orders older than 60 days

**Why.** Shopify only lets an app read the last 60 days of orders unless it also has the permission `read_all_orders`. For an app made in your own organization's Dev Dashboard this needs no Shopify approval.

1. Open **dev.shopify.com/dashboard**, then **Apps**, and your app.
2. **Versions → Create version.**
3. In **Access / Scopes**, add `read_all_orders` to the list (keep `read_orders`, `read_products`, `read_inventory`, `read_locations`).
4. **Release** the version.
5. Open your store's admin (`crayolaindia.myshopify.com/admin`). Shopify shows that the app is asking for a new permission: **approve** it. (Scope changes are not applied until the store approves them.)
6. In the app, **Settings → Connections → Shopify → Read now.**

*You should see:* the read takes a little longer; orders from before 17 Sep appear. **Revenue** for a range starting before 17 Sep no longer says "Partial period". Then repeat part 2 for an earlier month if you like.

*If nothing changes:* the permission was not approved on the store, or the version was not released. Shopify's page for the app shows the granted permissions: `read_all_orders` must be on the list.

---

## 7. Keep a backup off this computer

**Why.** The app now backs the database up by itself and proves each backup restores (Settings, Backups). The copies are on the same disk as the database, so a lost disk loses both.

1. Open File Explorer, go to `D:\D2C Growth\uploads`.
2. Copy the **`backups`** folder to a USB drive, or into a folder that syncs to the cloud (OneDrive, Google Drive). Also copy your **`.env`** file (the project's private settings) somewhere private: without `AUTH_SECRET` the saved Shopify and Meta keys cannot be read again.
3. Repeat weekly. To check the backups are healthy: **Settings → Backups** should say "Last verified backup" with today's or yesterday's date.

To restore, the steps (three situations) are in [backup-restore.md](./backup-restore.md).

---

## 8. Things I need from you to go further

These need accounts or access only you have. None is urgent; each unlocks automatic reading of one more source.

**PayU (transactions, refunds, settlements).** From the PayU merchant dashboard get the **Merchant Key** and **Salt** (usually under *Settings*, *API / Key and Salt details*; the menu name varies: *(confirm)*). Enter them under **Settings → Connections → PayU → Add key** (they are saved safely). PayU is not read automatically yet: until it is built, keep importing PayU's reports as files. Do not share the salt anywhere else.

**Google Ads.** The full click-by-click guide is [google-ads-setup.md](./google-ads-setup.md): Way 1 (download the campaign report and import it, works today) and Way 2 (developer token, Google Cloud OAuth client, refresh token, customer ID). Start the developer-token application now because it is the slow part. Other ways to connect tools, including through connectors, are in [integration-options.md](./integration-options.md).

**Prozo.** Ask your Prozo account manager for API credentials and documentation. A message you can send: *"Hello, we use Prozo for warehousing and shipping for [brand]. We would like API access to read our own data: shipments and their tracking status, COD remittance, NDR and RTO details and warehouse stock. Please send API credentials, the documentation, a sandbox, and tell us whether stock is available through the API and how often data can be fetched. Thank you."*

**Parker's Shopify connection (optional).** To read the Parker store automatically like Crayola: make a Dev Dashboard app for that store (see Settings, Connections, Shopify, "How to get the key"), switch to the **Luxor parker** brand and add its Client ID and secret there (shop address `<parker-store>.myshopify.com`).

**Say the word when you want these.** *"remove QA"*: I delete the QA Test Business (sample data) after you confirm. *Start with Windows*: run `npm run app:shortcuts -- -Autostart on` in the Terminal so the app starts when you sign in to the computer.

---

## If something does not work

| What you see | What to do |
|---|---|
| The Generate token button is grey on Meta | The system user has no app: part 1 steps A and C. |
| "Shopify didn't give a token…" | The app isn't installed on the store, or the version isn't released: Shopify Dev Dashboard, the app, **Installs → Install app**, pick the store. |
| A card says **Needs a look** | The message under it says why (a revoked key, a missing permission). Replace the key: **Replace key** on the card. |
| Source check says "don't cover the whole period" | Pick dates inside the orders you have imported (Data → Import History shows the range of each import). |
| An import says "Duplicate" or asks what to do with existing records | Choose **Update it** to rewrite what changed, **Leave it alone** to skip existing. Either can be undone: Data → Import History → Roll back. |
| The app won't open after a restart | Double-click **D2C Command Center** on the desktop, or `npm run app` in the Terminal. |
| Anything else | Copy the exact message (never a key or password) and send it to me. |
