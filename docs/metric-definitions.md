# Metric Dictionary

Every metric in the dashboard must trace back to an entry here: formula, required source fields,
and known limitations. **Status** says what exists today: *LIVE* metrics are computed from imported
data by `lib/metrics/` and are checked against figures worked out independently of the code (see
[Live sales metrics](#live-sales-metrics-exact-rules) below); everything else is still the definitional
contract the later milestones implement against, and its screen shows an honest "no data" state rather
than a number.

| Metric | Formula | Required Fields | Source(s) | Status |
|---|---|---|---|---|
| Gross Revenue | Σ (line item price × qty) before discounts/returns | order line items | Shopify | **LIVE** (Shopify orders import) |
| Net Revenue | Gross Revenue − Discounts − Cancellations − Refunds (returns after delivery have no source yet) | orders, refunds | Shopify | **LIVE** — refunds are dated to the order (the export has no refund date), so a refund never moves revenue between days |
| AOV | Net Revenue / Orders that stood | orders | Shopify | **LIVE** |
| Units Per Transaction (UPT) | Units on orders that stood / Orders that stood | order line items | Shopify | **LIVE** |
| Contribution Margin | Net Revenue − COGS − Marketing Allocation − Payment Fees − Shipping Cost − RTO Cost − Return Cost | orders, cost master, ad spend, gateway fees, shipping cost, RTO/return cost | Shopify + Cost Master + Ads + Gateway + Shipping | MISSING — needs cost master (none defined yet) |
| Contribution Margin % | Contribution Margin / Net Revenue | — | derived | MISSING |
| Gross Margin | Net Revenue − COGS | orders, product COGS | Shopify + Product Master | MISSING — COGS not yet provided |
| Net Profit / EBITDA-style | Contribution Margin − Fixed Operating Expenses | contribution margin, fixed costs | Cost Master (fixed) | NOT CALCULABLE until fixed costs are provided — will not be labeled "Net Profit" until then, per project rule |
| Marketing Spend | Σ ad platform spend | ad platform exports | Meta + Google | **LIVE** (Meta campaign / ad set / ad reports, Google campaign report) |
| CAC (blended) | Marketing Spend / New (first-time) Customers | orders w/ customer first-order flag, ad spend | Shopify (full history) + Ads | **LIVE** — only as complete as the imported order history |
| Cost per Purchase | Marketing Spend / Orders that stood | orders, ad spend | Shopify + Ads | **LIVE** — distinct from CAC; one customer can order many times |
| ROAS | Attributed Revenue / Ad Spend | platform-reported conversions or attributed orders | Meta/Google (self-reported) or Shopify (attributed) | **LIVE as platform-reported** (what each platform says it earned ÷ the spend that came with it); a Shopify-attributed ROAS is not possible, as Shopify's export doesn't say which ad an order came from |
| MER | Total Net Revenue / Total Marketing Spend | net revenue, total spend | Shopify + Ads | **LIVE** |
| LTV | Cumulative Net Revenue per Customer (period-bounded, not lifetime-projected unless flagged ESTIMATED) | full order history per customer | Shopify | MISSING |
| Repeat Purchase Rate | Customers with ≥2 orders / Total Customers (in period) | customer order counts | Shopify | **LIVE** — counts the order history that was imported, so it is only as complete as that history |
| RTO % | RTO Orders / (Delivered + RTO) Orders | shipment status | Shipping partner | MISSING |
| RTO Cost | Forward Shipping Cost + Reverse Shipping Cost for RTO'd orders | shipment cost, RTO flag | Shipping partner | MISSING |
| NDR % | NDR Orders / Total Shipped Orders | delivery attempt events | Shipping partner | MISSING |
| Return Rate | Returned Orders / Delivered Orders | returns | Shopify/Returns source | MISSING |
| Payment Success Rate | Successful Transactions / Attempted Transactions | payment transactions | Payment gateway | MISSING |
| Gateway Fee | Σ gateway-charged fee per transaction | payment settlement data | Payment gateway | MISSING |
| Days of Inventory | Available Stock / Avg Daily Sales Velocity | current stock, sales velocity | Inventory + Shopify | MISSING |
| Sell-Through Rate | Units Sold / (Opening Stock + Received) | stock movements, sales | Inventory + Shopify | MISSING |

## Live sales metrics (exact rules)

Source: Shopify's **Export orders** CSV (one row per line item). The SQL is `lib/metrics/sales.ts`, the
arithmetic is `lib/metrics/formulas.ts`, and the wording shown on screens and written into every export's
"About this export" sheet is `lib/metrics/definitions.ts`: change one, change all three.

**Which day an order belongs to.** The day it was placed, in the business's time zone (Asia/Kolkata unless
changed), not UTC: an order at 11:30 pm IST on the 31st is the 31st's. A period is a whole number of those days.

**Per order**, from its line items and the order's own columns:

| Quantity | Rule |
|---|---|
| Gross | Σ unit price × quantity over the order's lines |
| Discount | The order's discount (codes and line discounts) |
| Refunded | The refunded amount Shopify prints on the order. It includes any shipping and tax that was refunded |
| Refund counted | The smaller of Refunded and (Gross − Discount). Gross never held shipping, so a refund of shipping must not come out of it: a ₹400 order with ₹50 shipping, fully refunded (₹450), counts ₹400 and nets to 0, not −₹50 |
| Net (an order that stood) | Gross − Discount − Refund counted |
| Net (a cancelled order) | 0. The order is taken out in full, so its refund is not counted again |

**Per period** (sums over the orders placed in it):

| Metric | Rule |
|---|---|
| Gross revenue | Σ gross, every order placed (cancelled ones included) |
| Discounts | Σ discount, every order placed |
| Cancellations | Σ (gross − discount) over cancelled orders |
| Refunds | Σ refund counted over orders that were **not** cancelled |
| Net revenue | Gross − Discounts − Cancellations − Refunds |
| Orders placed / cancelled / that stood | count / count with a cancellation date / the difference |
| Cancellation rate | Cancelled ÷ placed |
| Average order value | Net revenue ÷ orders that stood |
| Units, UPT | Units on orders that stood; units ÷ orders that stood |
| COD share | Orders that stood and were paid on delivery ÷ orders that stood (the payment method Shopify prints decides COD vs paid online) |
| Discount rate, refund rate | Discounts ÷ gross; refunds ÷ (gross − discounts − cancellations) |
| Customers who bought | Distinct buyers (email, else phone) with an order that stood in the period. Orders with neither are not counted as customers; their revenue is still in every total, and the Customers screen says how many there are |
| New customers | Buyers with no earlier order that stood anywhere in the imported history |
| Returning customers | Buyers − new |
| Repeat customers | Buyers with two or more orders that stood in all of the imported history |
| Net revenue per customer, orders per customer | Net revenue ÷ buyers; orders that stood by identified buyers ÷ buyers |

**Not in net revenue:** shipping charged and tax. India's prices normally include GST, so net revenue
does too; the Revenue screen shows shipping and GST as notes beneath the walk. A division by zero is
"no answer" (a dash), never 0 or infinity.

**Honesty rules.** A tile's label says how far to trust it: *Actual* (read straight from the file),
*Calculated* (worked out from those), *Partial* (only part of the period or inputs are known).
A period is "complete" only if the imported files cover every day of it: the days before the first file and
after the last count as missing, and so do the days **between** files (import January and March, look at
February: nothing is imported for it). Otherwise the screen says *Partial period* and says which days are
missing. A change against the earlier period is shown only when **both** periods are complete: a half-imported
month against a full one, or the day still in progress against a finished one, would always look like a fall, so
it shows no change at all rather than a misleading one. Several ad platforms together are complete only for the days
every platform that has figures covers. "New customers" is shown as partial for a period that starts where the
imported history starts, because everybody looks new then. While a file named `SAMPLE-…` is loaded, every
screen and export says that part of what it shows is made-up sample data.

**How these are verified.** `lib/samples/shopify.ts` generates a made-up shop's orders (about 1,600 over 90
days) and works out these figures independently from the generated orders, not from the SQL. `npm run test:db`
imports that file through the real pipeline and checks every metric above, for seven periods (the whole sample,
October, September, a single day, a week, a range that starts before the data does, and one after it ends),
against those figures, and checks that a rollback puts every order back exactly. Browser runs then checked
the on-screen tiles and the exported totals against the same numbers.

## Live marketing metrics (exact rules)

Source: Meta Ads Manager exports (campaign, ad set or ad level, **with the Day breakdown**) and Google Ads'
campaign report. The SQL is `lib/metrics/marketing.ts`, the tiles `lib/metrics/marketing-kpis.ts`, the arithmetic
`lib/metrics/formulas.ts`, and the wording shown on screens and in exports `MARKETING_DEFINITIONS` in
`lib/metrics/definitions.ts`.

**What a row is.** One campaign (or ad set, or ad) on one calendar day, as the platform reports it; there is no
time zone to convert. A report whose rows each cover a whole date range cannot be spread over days without inventing
the split, so it is **rejected with instructions** ("export again with the breakdown Day"), never guessed at. A row
in a currency other than INR is rejected. Rows for the same campaign and day (an export with an extra breakdown such
as placement or age) are **added together**.

**Counted once.** A campaign can be imported at more than one depth (a campaign report and an ad set report). For each
campaign and day the **shallowest depth that has a row** is used and deeper rows are left out, so nothing is counted
twice; a day that only an ad set report covers is counted from the ad sets.

| Metric | Rule |
|---|---|
| Ad spend, impressions, clicks | Σ over the rows that are counted. Clicks are link clicks at Meta (what its own CTR and CPC use) |
| Click-through rate | Σ clicks ÷ Σ impressions, from the totals, never an average of each row's own rate |
| Cost per click, cost per 1,000 views | Σ spend ÷ Σ clicks; Σ spend × 1,000 ÷ Σ impressions |
| Purchases, purchase value (platform-reported) | What the platform says its ads led to, in its own attribution window: Meta's purchases, Google's conversions (which can be fractions). A file without these columns stores **"not reported", not zero** |
| ROAS (platform-reported) | Σ reported value ÷ the spend of the rows that **came with** a reported value, so a channel that reports nothing doesn't drag the ratio down |
| Cost per purchase (platform-reported) | The same idea over reported purchases |
| Marketing spend (all channels) | Meta + Google, each counted as above |
| MER | Shopify net revenue ÷ total marketing spend, for the same days |
| Cost per purchase (blended) | Total marketing spend ÷ orders that stood |
| CAC | Total marketing spend ÷ new customers (no earlier order that stood in the imported history) |

CAC and cost per purchase are always two numbers: CAC counts people, cost per purchase counts orders, and a repeat
buyer's order is not an acquisition. **Reach** is stored but not shown: summed over days it counts people more than
once. **Not built:** keyword and search-term reports, Shopping/Performance Max, and anything Shopify-attributed.

**Honesty rules.** A tile is "Partial" when the ad data covers only part of the period, a change against a period
the data doesn't fully cover is not shown, and a blended figure (MER, CAC, cost per purchase) needs **both** the ads
and the orders to cover the period. The Attribution screen puts each platform's claimed revenue next to Shopify's
net revenue and says plainly that the claims overlap.

**How these are verified.** `lib/samples/ads.ts` generates made-up Meta and Google reports for the same ninety days
as the sample orders and works out the totals independently. `npm run test:db` imports them through the real
pipeline and checks every figure above for seven periods, for a campaign imported at two depths, for depths that
differ by day, for a platform that reports nothing, for breakdown rows more than a loading chunk apart in the file,
and that a rollback restores everything exactly; browser runs checked the on-screen tiles, the blended figures
against the sample orders, and the exported totals.

## Attribution note (important, see brief §9)

Platform-reported revenue (Meta/Google "purchase conversion value") is **not** the same as
Shopify revenue and the two will not be summed as if additive — they overlap (both platforms can
claim credit for the same order under last-click/view-through rules) and are frequently inflated
relative to actual Shopify sales, especially post-iOS14 for Meta. Any attribution view will show
Shopify revenue, Meta-reported revenue, and Google-reported revenue side by side with the overlap
called out explicitly, not blended into one number, unless order-level UTM/click-ID matching is
available to do real attribution.

## CAC vs Cost-per-Purchase (important, see brief §11)

CAC counts **unique new customers** acquired; Cost-per-Purchase counts **orders** (a repeat
customer's 3rd order is not a new acquisition). These will always be shown as two separate
numbers, never merged.
