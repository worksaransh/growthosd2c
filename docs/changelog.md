# Changelog

What changed, newest first, in plain words. Each entry is one commit (the short code is its commit in git). The roadmap ([roadmap.md](./roadmap.md)) says what is done, pending and blocked; this says what happened when.

## 2026-11-17 (the small hours): RTO risk, and a Monthly P&L report

- **Operations, RTO risk:** a chance (in percent) that a recent cash-on-delivery order comes back, learned only from the brand's own delivered and returned parcels (in-transit ones have no outcome and are left out): the share of earlier parcels to the same pincode that came back, pulled toward the state, then the payment type, then the overall rate when a pincode has few parcels. It uses only pincode, state and payment type, and says how many parcels each score rests on.
- **It is tested on parcels it had not seen.** On the real Parker parcels, a model built from the older 805 parcels scored the newest 345: the riskiest fifth returned 20.3% against 7.2% overall (2.8×), and the safest fifth 1.4%. With fewer than 100 dated parcels the screen claims no accuracy.
- Not yet: parcels are not tied to orders (see the plan), so a listed order may already have shipped; and GoKwik's own RTO score is not used until its API is connected.
- **Reports:** a "Monthly P&L workbook" report beside the other ready-made ones (same permission as the P&L).

## 2026-11-17 (late night): All brands

- **All brands** (top of the sidebar, open to everyone signed in): every brand you can open, side by side for the chosen dates: net revenue and its change, orders, average order, ad spend, MER and how current each brand's data is, with a total. Each brand is read with your role **in that brand**, so a brand where your role has no revenue access shows no figures and is left out of the total (a database test puts a ₹9,999 order in such a brand and checks it never shows). A brand whose imported orders don't cover the dates is marked partial.

## 2026-11-17 (night): Data health on the Overview

- **Overview:** a Data health panel above the tiles: for the brand open, the last day each source covers (Shopify orders, Meta, Google, Prozo, PayU), how many days old that is, and a state: Fresh (up to 2 days), Getting old (up to 7), Old, or No data (never "fresh by default"), plus the count of open alerts. A role sees only the sources behind screens it can open. On your real data it shows, for example, Parker's orders as Old (last day 6 Nov) and Crayola's as Fresh.
- Not yet: choosing which tiles you see (Customize), and the search box and brand-freshness pill in the header.

## 2026-11-17 (evening): plan against actual

- **Profitability, Monthly plan:** the volume plan from your workbook: planned orders, average order value (ex-GST) and, optionally, marketing as a share of revenue, for each month. Needs the Costs and expenses permission; every change is in the activity log. New table `monthly_plans` (migration `20261117150000_monthly_plans`; undo: stop using the screen, dropping the table loses only the typed plan).
- **Monthly P&L, Plan against actual:** appears once any month has a plan. Orders (plan against orders not cancelled), gross order value (orders × average order value against gross product sales ex-GST) and marketing share of revenue (only for months whose marketing costs are known), each with the difference (actual minus plan) and its percent. A plan is labelled Plan and never mixed into an actual.

## 2026-11-17 (later): customers come back? The cohort table

- **Customers screen:** a cohort table by month of first order: the share of each cohort that ordered again in each following month, what each customer has paid so far (cumulative, after refunds, GST and shipping included: sales, not profit), and the second-order rate within 60 and 90 days. A month that is not over, and a 60 or 90 day window some customers have not had in full, show a dash, never a zero. The first month of the imported history is starred (it includes people who bought before). Looks at all imported orders, not the chosen dates.
- Checked against real rows in the database tests (time zone edge, cancelled first order, refunds, buyers with no identity) and on the real brands: for example Parker's September cohort of 364 customers has 1.4% ordering again in October.

## 2026-11-17: monthly bills and the Monthly P&L (from the Parker and Crayola workbooks)

**Added**
- **Profitability, Monthly costs:** a month's real bills typed in from the invoices, ex-GST, in the workbook's own lines (Prozo freight and warehouse invoices, GoKwik, Meta, Google, WhatsApp wallet top-ups, branding ads taken out, retainers, hosting, product cost). One amount per line per month per brand. A line left empty is removed and stays missing, never zero. A shared invoice (Prozo bills Parker and Crayola together) is entered as the whole invoice plus this brand's percent. Needs the Costs and expenses permission; every change is in the activity log.
- **Profitability, Monthly P&L:** one column per month, a Total and each line as a share of revenue. Revenue ex-GST is worked out from Shopify at 18% GST (marked Calculated). Costs are the bills (marked Actual); Meta and Google spend come from the platform data when no bill is entered (marked †). Net result before product cost always; net profit only when the month's product cost is entered; a month with a whole section of costs missing says partial (*).
- New table `monthly_costs` (migration `20261117100000_monthly_costs`). Undo: stop using the screen; dropping the table loses only what was typed in.

**Added later the same day**
- The Monthly P&L downloads as Excel or CSV in the workbook's layout (Export menu, "Monthly P&L (workbook layout)"): one column per month, Total, % of revenue, a notes sheet saying what is calculated and what is missing.
- Engraving and personalization is its own revenue line, taken out of goods sold (Shopify sells it as the product line "Personalization Charge"). Checked on the real Parker orders: September has 38 such lines worth ₹9,500 incl. GST, which is exactly the workbook's ₹8,050.85 ex-GST.

**Not yet:** plan against actual (monthly orders, AOV and target), GoKwik fees by payment method.

## 2026-11-14 (night): Prozo, backups, and the step-by-step guide

**Fixed (found by running the real Parker Prozo files through the app's logic; counts only, nothing written)**
- `4b89db5` Prozo's underscore statuses (`FAILED_DELIVERY`, `OUT_FOR_DELIVERY`, `RTO_INTRANSIT`) were stored as delivered or in transit: 82 of 1,320 parcels were wrong (delivered 1,013 instead of 934; delivery rate 88.1 % instead of 87.0 %).
- `469d00c` "Total Attempts" was read as failed attempts (the NDR screen counted 87.6 % of parcels as NDR), and "Pickup State / City / Pincode" was read as the delivery location (every parcel said Haryana). A field can now rule out headers by word (`notHeaders`), also in saved mappings.

**Added**
- `469d00c` An importer for Prozo's **NDR report**: adds the courier's reason to parcels already loaded, never invents a parcel, never wipes a reason, never changes a status or location, undoes exactly.
- **Backups** (Settings, Backups; `npm run backup`, `backup:list`, `backup:restore`): a verified backup every 24 hours while the app runs. Each copy is restored into a scratch database and compared with the live one table by table before it counts. Retention (7 daily, 4 weekly, 6 monthly), a refusal to write over an existing database, a live swap that keeps the old database and undoes itself if the copy is bad. Guide: [backup-restore.md](./backup-restore.md).
- [your-steps.md](./your-steps.md): every step that needs you, one click at a time (Meta token, recording the Crayola check, the Parker fixes, the Parker check, older Crayola orders, off-computer backup, PayU, Google Ads, Prozo).
- The Meta card's "How to get the key" is now the detailed version.

**To apply on your real data (not done: it changes production data):** re-import `orders_export_1.csv` with *Update it* (3 lines); roll back the Prozo shipments import and import the file again; import the NDR report. Steps in [your-steps.md](./your-steps.md), parts 3 and 4.

## 2026-11-14 (evening): the next-phase brief, phases 1 and 2

**Fixed**
- `e83f185` **Order lines.** The same item twice on one order (a gift set bought twice, a personalization charge per item) was dropped as a "duplicate row". Found by checking the real Parker export against the database: ₹1,618 and 3 units were missing. Fixed; re-importing the file with *Update it* restores them.
- `f62212c` **Ads.** A campaign renamed in the platform stays one campaign when the export has its id (no more doubled days); spend in another currency (USD header, "$50", a non-INR Meta account) is refused instead of read as rupees; ids Excel had shortened (1.20211E+14) are refused instead of merging campaigns.
- `50f5010` **Sessions.** Turning two-step on or off, or replacing recovery codes, now ends every other session of the account (the one that did it stays). A sign-in lasts 7 days from the last visit and 30 days at most (it had no end).
- `fca0c78` **Ranges and shares.** Date ranges are limited to five years, with a notice on screens and a refusal on downloads and reports; long charts no longer crash; "Top states" and "Top products" show shares of the real total, not of the eight shown.
- `696e7d2` **Charts.** A day no imported file covers is a shaded gap, not a zero (eight charts and the previous-period line).
- `c21bd39` **Phone.** The menu takes focus, traps it, gives it back and locks page scroll; one Escape closes one layer; popovers take focus; touch targets are 44px; form fields are 16px (no zoom on focus).
- `2b1fa60` **Customers.** Placeholder emails and made-up or Excel-shortened phone numbers no longer merge strangers into one customer; a phone-only order joins an email customer only when exactly one customer holds that number.
- `fcd7a56` **Checks.** `npm run check` (lint, types, unit tests, optionally database tests and the build) and a CI workflow file.

**Added**
- `3e974ef` **Source check** (Data, Source check) and two new statuses, **Verified** and **Mismatch**. A figure is Verified only because someone compared it with Shopify's own report for exactly that period and the two agree. Revenue and Orders say so; the Orders placed tile takes the label.
- The P&L export says in the file when a long range is cut to its latest 24 months.
- Documents: [reconciliation-2026-11-14.md](./reconciliation-2026-11-14.md) (what was checked against Shopify and the file, what matched, what couldn't be checked), [security.md](./security.md), the data-status rules in [metric-definitions.md](./metric-definitions.md), the phase-by-phase status in [roadmap.md](./roadmap.md).

**Found and not fixed (kept visible)**
- An ads export with no id column, under a renamed campaign, still double counts (nothing links the two names).
- Campaign names are matched case-sensitively. List exports stop silently at one million rows. Exports fill uncovered days with zero (their notes say what is covered).
- The Parker orders have not been compared with Shopify's own report: the connector in use reads only the Crayola store.

## 2026-11-14 (afternoon): connecting Shopify and Meta

- `4913646`, `129dcd0`, `aebaaa5` **Connections.** A key per platform per brand, checked with the platform and sealed; Shopify (orders, product costs, stock) and Meta (campaigns) read automatically as often as chosen, with Read now. A Shopify Dev Dashboard app connects with its Client ID and Client secret (a 24-hour token, renewed by itself). First real read of the Crayola store the same day.

## Earlier

See the roadmap, rows 1 to 30, and [plan-v2.md](./plan-v2.md) for brands (`6060cce`) and the plan.
