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
4. GA4 and Clarity data (in progress): sessions and on-site behaviour by channel, to see whether the checkout drop-off starts on the product page or at payment.

## 7. Dashboard changes made today
- NDR screen: reasons folded into plain groups, split by courier, payment type and state, plus a daily chase list.
- New Campaign payback screen (spend vs orders by Meta campaign, with the unmatched share shown).
- New "Data up to" bar under the header showing each source's newest date, amber when behind.
- Proship's "Reason For Failed Delivery" is now read; abandoned carts added; Google and Meta history loaded for both brands.
