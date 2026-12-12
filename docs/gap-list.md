# What is still missing in the dashboard (12 Dec 2026)

Built from what the real data (Parker + Crayola) shows against what the screens do. Each item says what to code in the **backend** (data, jobs, APIs) and the **UI/UX** (screens). Order inside each group is priority.

## A. Data that is not coming in yet

| # | Missing | Backend to code | UI / UX |
|---|---|---|---|
| A1 | **Meta Ads live (API)**. Today it is by file. | Meta Marketing API connector (long-lived system-user token, ad account ids for Parker `27304385895913215`, Crayola `987521594220066` + the second Crayola account). Nightly sync of campaign / ad set / ad / daily, 28-day re-pull because Meta restates. | Connections card with "Test" and last-sync time. Sync-failed banner. |
| A2 | **Google Ads live (API)**. Google retired developer tokens in Sept 2026, so use the OAuth path in `docs/google-ads-setup.md`. | Google Ads connector, daily campaign rows, conversion value column (Crayola has 0). | Same card. |
| A3 | **GoKwik by API / scheduled export**. Reports are downloaded by hand today (orders, payments, settlements, refunds, abandoned carts). | GoKwik merchant API or scheduled-report email ingest. Daily job. | "Last report read" per report type, and a gap warning if it is older than 2 days. |
| A4 | **Proship / Prozo by API or webhook**. MIS file by hand today; Crayola only has 12 Nov onward. | Proship tracking webhook (needs `PUBLIC_BASE_URL`), plus daily MIS pull. Crayola Proship history before 12 Nov. | Webhook status page already exists. |
| A5 | **Shopify older orders**. API has only the last 60 days without `read_all_orders`. | Request `read_all_orders` for Parker and Crayola, then back-fill. | Back-fill progress bar on the Connections screen. |
| A6 | **GA4 and Clarity real accounts**. Readers are built and tested on fakes only. | Service-account JSON + property ids; Clarity project tokens. | Connection test button with the real error. |
| A7 | **Meta purchases / ROAS columns**. Export has none, so Meta's own claimed revenue is blank. | Add purchase value and purchases to the report or API pull. | Meta-claimed vs real ROAS side by side. |
| A8 | **Parker: 404 old parcels unlinked** to orders. | Done once A5 lands (link job already exists). | Data-quality card shows the count falling. |
| A9 | **Product costs (COGS)** for true profit. | CSV or Shopify cost-per-item pull. Check coverage in `lib/coverage.ts`. | "Profit is estimated until costs are added" notice. |

## B. NDR and delivery analysis (data is now in; screens are thin)

Found today: Proship's "Reason For Failed Delivery" was not being read. Fixed and re-imported, so NDR reasons now load (Parker: 329 RTO parcels, 326 with a reason; top reasons are customer refused, not available, wants future delivery, door-step not attempted).

| # | Missing | Backend to code | UI / UX |
|---|---|---|---|
| B1 | **NDR dashboard**: reasons ranked, by courier, by state / pincode, and by payment type (COD vs prepaid). | Group reasons into clean buckets (refused, not available, address, future delivery, other) in one mapping file. Store `NDR Status` (initiated / reported / closed) and the 1st-3rd attempt dates, which are not stored now. | New screen Operations → NDR, with a "reason → share → RTO rate" table. |
| B2 | **NDR action queue**: open NDRs to call or reattempt today. | Open-NDR query by age. Optional Proship NDR action API (reattempt / change address). | Task list with age, customer's city, one-click copy of the order, and an "actioned" tick. |
| B3 | **RTO risk and prevention**: Proship gives `RTO Score` and `RTO Risk` per parcel, and GoKwik gives `Risk Flag` per cart. | Keep both fields; join to order and payment type. | Show RTO rate by risk band, and "COD from high-risk pincodes" list. |
| B4 | **Delivery time and SLA**: promised vs actual date (`Estimated Delivery Date`, `Delivery Date`), first-attempt delivery rate. | Store estimated date; compute days late. | Courier scorecard with on-time %, avg days, first-attempt %. |
| B5 | **Cash-on-delivery remittance**: what couriers owe you. | Parse COD remittance report (Proship / Prozo). | Money-owed card on Reconciliation. |
| B6 | **Return / RTO cost** per parcel and per reason. | Already stored (`Merchant Price RTO`); join to reason. | "RTO costs ₹X, ₹Y of it from refusals." |

## C. Marketing and growth analysis

| # | Missing | Backend to code | UI / UX |
|---|---|---|---|
| C1 | **Attribution models** beyond last click (first, linear, position). | Store the journey touches; model functions in `lib/attribution`. | Model switcher on Order sources. |
| C2 | **Blended MER / true ROAS per brand per day**: total revenue / total ad spend (Meta + Google). | Daily join of orders and both ad spends. | One headline row on the home screen. Show the Parker finding (₹1.75 per ₹1 on Meta-tagged orders) and Crayola's (₹0.55). |
| C3 | **Campaign and creative level profit**. | Match utm campaign id (Meta ids appear in `utm_campaign`) to Meta campaigns. | Table: campaign → spend → tagged orders → cost per order. |
| C4 | **Abandoned-cart recovery**: who to re-message. Today carts are anonymous on purpose. | Decide with you: keep phone / email under consent, or hand the cart link to GoKwik Engage / WhatsApp. | "Recoverable value" card, with a privacy switch. |
| C5 | **Cohorts and repeat rate / LTV**. | Customer id from orders (hashed), cohort tables. | Cohort heatmap, repeat purchase curve. |
| C6 | **Product performance**: sell-through, returns by product, margin by product. | Line-item table already in Shopify data; add rollups. | Product screen with a sort by profit. |
| C7 | **Discount and coupon impact** (the carts show `VOL-BUY`, `SPIN10`). | Coupon on orders; compare with abandoned carts. | Coupon table: orders, discount given, margin left. |
| C8 | **Pincode / state heatmap** for orders, RTO, NDR. | Pincode on shipments is stored; add geo rollup. | India map plus top 20 table. |
| C9 | **Forecasting and alerts** (spend pacing, stock-out, RTO spike). | Rules exist in `lib/alerts`; add RTO spike, payment-failure spike, ad-spend overrun. | Notification bell, email or WhatsApp delivery. |

## D. Product / platform

| # | Missing | Backend to code | UI / UX |
|---|---|---|---|
| D1 | **Scheduled refresh and a "data freshness" bar**. | Job runner for each connector; per-source "last data day". | Top-bar chip: "Meta 12 Dec · GoKwik 11 Dec · Proship 12 Dec". |
| D2 | **Report builder and scheduled PDF / email**. | Saved views + schedule table + mailer. | Drag-and-drop metric picker, weekly email. |
| D3 | **Billing, plans, tenant signup** (if you sell it). | Stripe or Razorpay, plan limits. | Pricing page, onboarding wizard. |
| D4 | **Hosting**: runs on your PC today. | Docker, managed Postgres, backups, HTTPS, secrets store. | None. |
| D5 | **Tracking pixel / server-side events**. | Collector endpoint and event table. | Event health screen. |
| D6 | **Mobile layout and dark mode review**, loading skeletons, empty states with a "how to fix" link. | None. | Pass over every screen at 375 px; add skeletons. |
| D7 | **Ask AI**: needs `ANTHROPIC_API_KEY`; add suggested questions and saved answers. | Key, rate limits exist. | Starter question chips, share link. |
| D8 | **Audit log screen** and per-role views. | Audit rows are written already. | Filterable log table. |

## E. Things only you can do

1. Run `npm run db:set-password`, sign in.
2. Fix the GitHub login, then `git push -u origin main`.
3. Add `ANTHROPIC_API_KEY` to `.env`.
4. Give tokens or keys for A1, A2, A3, A6 (put them in the Connections screen yourself).
5. Approve the Shopify `read_all_orders` scope (A5).
6. Decide C4 (customer contact data for recovery) and D3/D4 (selling it, and where to host).

---

## Status update, 12 Dec 2026 (later)

**Built since this list was written:** NDR groups/cuts/chase list (B1, B2 partly), campaign payback (C3), coupons (C7), geography by state and pincode (C8), data-freshness bar (D1), Home "needs attention today" card, loading placeholders, abandoned-carts trend chart, GA4 and Clarity loaded for both brands (A6 by file), hosting files `Dockerfile` and `docker-compose.prod.yml` (D4, untested).

**Already existed (listed in error above):** blended MER, cohorts (C5), RTO risk (B3), product profitability (C6), alert rules for RTO / payment success / ad spend / data age (C9), activity log (D8).

**Still not built:** live Meta / Google / GoKwik / Proship APIs (need your tokens), Shopify `read_all_orders`, report builder and scheduled email (D2; needs an email sender configured), billing (D3; needs your plan and pricing decision), tracking pixel (D5), NDR actions through Proship's API (B2), cash-on-delivery remittance (B5), delivery-time scorecard (B4), attribution models (C1), recovery messaging (C4; needs your privacy decision), a full mobile/dark-mode visual pass (needs a signed-in session).

---

## Status update, 12 Dec 2026 (evening)

**Built:** New customers (nCAC, nROAS, repeat rate, by channel), WhatsApp and KwikEngage orders with attribution %, Returns / RTO / lost / refunded / cancelled and draft orders (draft capture added to the Shopify sync: needs the `read_draft_orders` permission), and `docs/api-integration.md` (what each platform needs, and the two request messages to send).

**Still missing:** customer-initiated reverse pickups (need Proship's reverse report or API), messaging cost and sent/read counts (need a KwikEngage export), live API connections (need your keys).
