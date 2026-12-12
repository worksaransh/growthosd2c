# Next steps, from your own data (12 Dec 2026)

Every number below was read from the dashboard's database (last 30 days, 12 Nov to 11 Dec, unless it says otherwise). Where a number is a guess, it says so.

## 1. Fix Crayola's ad-link tagging first
- 66 Crayola orders carry a Meta tag; **0** of them match a Meta campaign name. Parker matches 273 of 583 (47%).
- Without it, Crayola's campaign-level return on spend cannot be read. Crayola spent ₹128,006 on Meta in 30 days and its Meta-tagged orders were worth ₹69,786 (about ₹0.55 back per ₹1).
- **Do:** in Meta, set every ad's URL parameter to `utm_campaign={{campaign.name}}` (and `utm_content={{ad.name}}`). The new Campaign payback screen fills in by itself once tags match.

## 2. Parker: the payment step is where buyers leave
- 1,434 of Parker's abandoned carts in 30 days were left at the **payment page**, far more than any other step (address page: 299, payment pending: 142, login OTP: 88).
- Parker's checkout finish rate by channel: Direct 38%, Meta ads 33%, Google ads 23%, GoKwik's own re-engagement 19%.
- **Do:** look at the payment options GoKwik shows (UPI first, fewer steps, COD fee wording). Compare "payment failed" and "payment pending" carts in Payments, to see whether it is gateway failures or buyers backing out. *Not proven from the data: which of the two it is.*

## 3. Parker's returns: refusals are the biggest controllable loss
- About 15% of Parker's parcels end as a return (329 of 2,213 since 1 Jun). The failed-delivery reasons are mostly **customer refused** and **customer not available**.
- **Do:** (a) call-confirm cash-on-delivery orders before dispatch, (b) use the Chase-today list on the NDR screen daily so a parcel is acted on before its last attempt, (c) check RTO risk by pincode on the RTO risk screen and move high-risk pincodes to prepaid-only. The NDR screen now shows the split by payment type and state, so (c) can be decided from real numbers.

## 4. Meta spend is much larger than the last 30 days suggest
- Parker has spent ₹777,144 on Meta since 20 Jun; Crayola ₹576,872 since 11 May. Crayola's orders only start in the app from 17 Sep, so **its early spend has no orders to compare to**. Do not judge Crayola's lifetime return on spend from this until Shopify's older orders are back-filled (needs the `read_all_orders` permission).

## 5. Google Ads is small, so measure before scaling
- Parker spent ₹71,394 and Crayola ₹1,603 on Google in 30 days. Parker's Google-tagged checkouts finish at 23%, lower than Meta (33%).
- **Do:** run Google conversion tracking against real orders for a month before moving budget; Crayola's 0 conversions on Google may be a tracking gap, not a performance result. *This is a guess to test, not a finding.*

## 6. Data to add next (in this order)
1. Shopify `read_all_orders` for both stores (unlocks lifetime comparisons and the 404 unlinked Parker parcels).
2. Proship for Crayola before 12 Nov, and Crayola's second Meta ad account ("Luxor Crayola (Brand)").
3. Meta and Google by API instead of files (see `docs/gap-list.md`, items A1 and A2) so these numbers stay current without downloading.
4. GA4 and Clarity data: sessions and on-site behaviour by channel, to see whether the checkout drop-off starts on the product page or at payment. Status (12 Dec): Clarity is connected by API for both brands and reads once a day; GA4 is loaded from CSV and the live API connection waits on Google accepting the service account as a Viewer; store conversion rate (Shopify orders over GA4 sessions) is on the traffic screen.
5. Parcels that cannot be tied to a Shopify order (Parker 406, Crayola 43): Prozo writes its own order reference and recent Shopify orders carry no tracking number, so neither the AWB nor the reference matches. Fix at the source: ask Prozo/Proship to include the Shopify order number in the shipment report, or push the AWB back to Shopify as the tracking number.

## 7. Dashboard changes made today
- NDR screen: reasons folded into plain groups, split by courier, payment type and state, plus a daily chase list.
- New Campaign payback screen (spend vs orders by Meta campaign, with the unmatched share shown).
- New "Data up to" bar under the header showing each source's newest date, amber when behind.
- Proship's "Reason For Failed Delivery" is now read; abandoned carts added; Google and Meta history loaded for both brands.

## 8. From Google Analytics and Clarity (13 Sep to 11 Dec for GA4; Clarity is the last 30 days)
Numbers are each tool's own count and won't match Shopify exactly. Orders and revenue below are Shopify's for the same dates.

| | Parker | Crayola |
|---|---|---|
| GA4 sessions | 232,685 | 18,139 |
| Shopify orders | 2,142 | 228 |
| Orders per session | 0.92% | 1.26% |
| GA4 purchase revenue vs Shopify | ₹16.0 lakh vs ₹18.6 lakh (86%) | ₹1.59 lakh vs ₹2.01 lakh (79%) |

- **Crayola's organic social out-earns its paid social per visit:** about ₹14 per session (4,074 sessions, ₹57,738) against ₹7 for paid social (9,603 sessions, ₹67,735). Worth checking whether the organic posts or creators can be turned into ads or repeated.
- **Parker's "Direct" traffic is big and earns almost nothing:** 35,835 sessions (15%) for ₹55,020 of revenue, about ₹1.5 a session, against ₹9 for paid social. Clarity also flags 7% of Parker's sessions as bots (30% for Crayola). Part of "Direct" is likely untagged links or bot traffic. *This is a likely explanation, not proven.* Fix: tag every link you share, and filter bots in GA4.
- **Parker's paid search is healthy:** 32,920 sessions and ₹159,459 in GA4, about ₹4.8 a session, yet Google Ads spend was only ₹71,394 in 30 days. Compare this with Meta's before moving budget.
- **Mobile in-app browsers dominate** (Parker: Facebook and Instagram apps are 47% of sessions; Crayola: Instagram app alone is 47%). Test the store inside the Instagram and Facebook in-app browsers, since that is where most buyers see it. Crayola's page-speed score is 76 with layout shift 0.16 (needs work); Parker's is 85.
- **Dead clicks:** 5.5% of Parker's sessions (4,243) and 11.6% quick-backs (8,914). Open Clarity's recordings for the top pages (the Vector Calligraphy Chrome Trim page has 19,912 views, the most) to see what buyers tap that does nothing.
- **Clarity cannot see checkout:** Parker shows only 26 checkout events against 1,812 add-to-carts, because checkout is on GoKwik's page, outside the site. Use GoKwik's abandoned-cart data (the Abandoned carts screen) for that stage.
- **Parker's Clarity records 8,190 script errors**, 61% "java object is gone" (an in-app browser issue). Crayola has 11,587, mostly generic "script error". Ask your theme developer to check; it can affect tracking.

*Not loaded:* GA4 users and purchases (the export had no such columns, and saving a customised GA report changes your GA account, which I didn't do without asking), and Clarity day-by-day history (Clarity's dashboard only gave 30-day totals; the live connection with a Clarity API token would build daily history from here).
