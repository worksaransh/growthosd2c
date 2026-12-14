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
| Contribution Margin | Revenue kept − COGS − packaging/warehouse/other − Shipping − RTO Cost − Payment Fees − Marketing | orders, cost master, ad spend, gateway fees, shipping cost, RTO cost | Shopify + Cost Master + Ads + Gateway + Shipping | **LIVE** ([rules](#live-profitability-metrics-exact-rules)): revenue kept is net revenue less orders whose parcel came back; marketing is the period's ad spend, not shared among orders. *Return cost* (customer returns after delivery) has no source yet |
| Contribution Margin % | Contribution Margin / Revenue kept | — | derived | **LIVE** |
| Gross Margin | Net Revenue − COGS | orders, product COGS | Shopify + Product Master | **LIVE** — on revenue kept (net revenue less orders that came back), with the product cost from [Cost Master](#cost-master-the-inputs-to-every-margin); Missing, and said so, for SKUs with no cost |
| Net Profit / EBITDA-style | Contribution Margin − Fixed Operating Expenses | contribution margin, fixed costs | Cost Master (fixed) | **LIVE as "Operating profit"** (before tax, interest and depreciation), worked out only once some expense is entered in Cost Master; never labelled "Net Profit" |
| Marketing Spend | Σ ad platform spend | ad platform exports | Meta + Google | **LIVE** (Meta campaign / ad set / ad reports, Google campaign report) |
| CAC (blended) | Marketing Spend / New (first-time) Customers | orders w/ customer first-order flag, ad spend | Shopify (full history) + Ads | **LIVE** — only as complete as the imported order history |
| Cost per Purchase | Marketing Spend / Orders that stood | orders, ad spend | Shopify + Ads | **LIVE** — distinct from CAC; one customer can order many times |
| ROAS | Attributed Revenue / Ad Spend | platform-reported conversions or attributed orders | Meta/Google (self-reported) or Shopify (attributed) | **LIVE as platform-reported** (what each platform says it earned ÷ the spend that came with it); a Shopify-attributed ROAS is not possible, as Shopify's export doesn't say which ad an order came from |
| Delivered ROAS | Revenue kept ÷ Marketing Spend, where kept = delivered orders in full + returned orders at 0 + open orders × (1 − return rate of finished parcels of the same payment type) | orders, linked parcels (Prozo/Proship), ad spend | Shopify + Shipments + Ads | **LIVE** — ESTIMATED while any order has no delivery outcome yet (it says how many) |
| MER | Total Net Revenue / Total Marketing Spend | net revenue, total spend | Shopify + Ads | **LIVE** |
| LTV | Cumulative Net Revenue per Customer (period-bounded, not lifetime-projected unless flagged ESTIMATED) | full order history per customer | Shopify | MISSING |
| Repeat Purchase Rate | Customers with ≥2 orders / Total Customers (in period) | customer order counts | Shopify | **LIVE** — counts the order history that was imported, so it is only as complete as that history |
| RTO % | RTO Orders / (Delivered + RTO) Orders | shipment status | Shipping partner | **LIVE** (Prozo shipments report): parcels still on their way are in neither count |
| RTO Cost | Forward Shipping Cost + Reverse Shipping Cost for RTO'd orders | shipment cost, RTO flag | Shipping partner | **LIVE**, over the returned parcels whose report carried a charge |
| NDR % | NDR Orders / Total Shipped Orders | delivery attempt events | Shipping partner | **LIVE**: parcels with a failed attempt ÷ parcels that weren't cancelled (needs the report's attempt count or status) |
| Return Rate | Returned Orders / Delivered Orders | returns | Shopify/Returns source | MISSING: no report carries returns after delivery. Shopify's *refund rate* (orders with a refund ÷ orders that stood) is live, under its own name, on the Returns screen |
| Payment Success Rate | Successful Transactions / Attempted Transactions | payment transactions | Payment gateway | **LIVE** (PayU transaction report): attempted = successful + failed + backed out; pending attempts are in neither |
| Gateway Fee | Σ gateway-charged fee per transaction | payment settlement data | Payment gateway | **LIVE**, over the payments whose report carried a fee (the settlement report's fees are shown apart) |
| Days of Inventory | Available Stock / Avg Daily Sales Velocity | current stock, sales velocity | Inventory + Shopify | MISSING |
| Sell-Through Rate | Units Sold / (Opening Stock + Received) | stock movements, sales | Inventory + Shopify | MISSING |

## Live sales metrics (exact rules)

Source: Shopify's **Export orders** CSV (one row per line item). The SQL is `lib/metrics/sales.ts`, the
arithmetic is `lib/metrics/formulas.ts`, and the wording shown on screens and written into every export's
"About this export" sheet is `lib/metrics/definitions.ts`: change one, change all three.

**Which day an order belongs to.** The day it was placed, in the business's time zone (Asia/Kolkata unless
changed, on Settings → Business), not UTC: an order at 11:30 pm IST on the 31st is the 31st's. A period is a whole number of
those days. Changing the time zone moves records between days on every screen and export; nothing imported is altered. The
month the financial year starts (April unless changed) is what *Year to date* and the quarters count from.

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

## Live operations metrics (exact rules)

Source: Prozo's shipments report (one row per parcel, identified by its AWB). The SQL is `lib/metrics/operations.ts`, the
tiles `lib/metrics/operations-kpis.ts`, the arithmetic `lib/metrics/formulas.ts`, and the wording shown on screens and in
exports `OPERATIONS_DEFINITIONS` in `lib/metrics/definitions.ts`.

**Which period a parcel is in.** The day it was **picked up** (in the business's time zone), or, for a report with no pickup
date, the order's date. It is judged by how its journey stands in the **latest** report, so a parcel picked up last week may
still be on its way: it is counted as on the way, not as delivered or returned.

**Status.** A courier names statuses its own way, so the text is read by rules (`classifyShipmentStatus`): *delivered*,
*on the way* (picked up, in transit, out for delivery), *failed delivery attempt (NDR)*, *returned to origin (RTO)* in any
stage, *cancelled*, *lost or damaged*. A recorded delivery or return date settles a soft status ("in transit",
"undelivered"); it never overrides a cancellation or a loss. An unrecognised status is not guessed: it falls back to the
dates, and the courier's own text is always kept. A parcel is never dropped for having an unfamiliar status.

| Metric | Rule |
|---|---|
| Shipments picked up | Parcels in the period (cancelled ones included) |
| Journeys ended | Delivered + returned to origin |
| Delivery rate | Delivered ÷ journeys ended |
| RTO rate | Returned to origin ÷ journeys ended (delivery rate + RTO rate = 100%) |
| Failed-delivery rate (NDR) | Parcels with at least one failed attempt, or failing now ÷ parcels that weren't cancelled. How they ended: delivered, returned, still open |
| Average / median delivery time | Days from pickup to delivery, over delivered parcels that have both dates |
| Shipping cost | The parcel's total charge from the report, else freight + COD fee + return charges + other charges. **Only parcels whose report carried a charge are counted**, and the screen says how many that is. A charge the file didn't give is "not reported", never zero |
| Cost per shipment | Cost ÷ parcels that came with a charge |
| Shipping cost as a share of order value | Cost ÷ the order value of those same parcels |
| Cost of returned parcels | The charges of the parcels that came back (going out and coming back) |
| COD collected, paid back, still owed | Cash on delivery for COD parcels that arrived; the part with a remittance date in the report; the difference |

**Tying a parcel to its order.** By the order reference the report gives (the order number, with or without "#", or
Shopify's order id), when the figures are worked out, not when the file is imported: it doesn't matter which of the two files
came first, and a parcel whose order isn't in Shopify's export is still kept. Where the report leaves out the payment mode,
the state or the order value, the matched order's own are used.

**Honesty rules.** A period the shipments don't fully cover is "Partial" (gaps between files count), a change against
another period is shown only when both are whole, and a period whose parcels are mostly still on their way says so: "x% of
this period's parcels are still on their way, so delivery and return rates will keep moving." Prozo's column names are a
best guess; the mapping step is the safety net, and an AWB that Excel has shortened to `3.00E+13` is rejected with
instructions rather than loaded as a different number.

**How these are verified.** `lib/samples/prozo.ts` generates a made-up courier report for the sample orders (about 1,600
parcels, with couriers, delivery times, failed attempts, returns, charges and COD remittances) and works out the figures
independently. `npm run test:db` imports it through the real pipeline and checks every figure above for seven periods
(including the latest days), every status the sample prints, a thin report that leaves charges out, updates and rollbacks;
browser runs checked the five Operations screens, the Overview tile and the exports against the same numbers.

## Live payment metrics (exact rules)

Source: PayU's merchant reports, three of them: **transactions** (every payment attempt), **refunds** and **settlement**
(the payouts to the bank). The SQL is `lib/metrics/payments.ts`, the tiles `lib/metrics/payments-kpis.ts`, the arithmetic
`lib/metrics/formulas.ts`, and the wording shown on screens and in exports `PAYMENTS_DEFINITIONS` in
`lib/metrics/definitions.ts`.

**Which period a record is in.** A payment, on the day it was **made**; a refund, on the day it was **refunded** (so
"refunds in October" can be for September's payments); a payout, on the day it was **settled**. All in the business's time
zone. A payment is known by PayU's own id, else by the merchant's id, and is never loaded twice under both.

**Status.** A gateway names statuses its own way, so the text is read by rules (`classifyPaymentStatus`): *successful*,
*failed* (failure, bounced, declined, dropped, timed out), *buyer backed out* (cancelled), *not yet resolved* (pending,
initiated), *refunded*, *chargeback* (or dispute). "Unsuccessful" is a failure, not a success. A status it doesn't recognise
is left **pending**, never guessed to have worked, and the gateway's own text is always kept.

| Metric | Rule |
|---|---|
| Payment attempts | Every payment in the transaction report in the period |
| Payment success rate | Successful ÷ (successful + failed + backed out). Pending payments are in neither count |
| Collected online | The amount of the successful payments (a later refund or chargeback is shown apart, not netted off) |
| Value of failed and abandoned attempts | The amount of the failed and backed-out attempts |
| Gateway fees | The fee the gateway charged on the successful payments, and the GST on it, **over the payments whose report carried a fee**; the screen says how many that is. A fee the report didn't give is "not reported", never zero |
| Effective fee rate | (Fees + GST) ÷ collected, over the same payments |
| Collected, less fees | Collected − fees − GST: what reaches the bank before refunds |
| Refunded | The refund report's refunds in the period; the refund rate is refunds in the period ÷ collected in the same period |
| Not yet paid out | Successful payments with no settlement date, shown only when a report carries settlement dates |
| Paid out | The net amount of the settlement report's payouts in the period |

**Tying a payment to its order.** By the order number the report names, or by the **payment reference Shopify prints** for
the order (the merchant transaction id or PayU's id), when the figures are worked out: it doesn't matter which file was
imported first. An attempt that never became an order is counted like any other; the Transactions screen says how many
successful payments could not be tied to an order, and Reconciliation lists them.

**Honesty rules.** A period the payments don't fully cover is "Partial", a change against another period is shown only when
both are whole, a tile whose report (refunds, settlements) hasn't been imported says so instead of showing a zero, and a
PayU id Excel has shortened to `4.03994E+17` is rejected with instructions. PayU's column names are a best guess; the
mapping step is the safety net.

**How these are verified.** `lib/samples/payu.ts` generates made-up PayU reports for the sample orders (about 1,000
attempts with UPI, cards and net banking, failures, abandoned attempts, chargebacks, fees with GST, refunds and daily
payouts) and works out the figures independently. `npm run test:db` imports them through the real pipeline and checks every
figure above for seven periods, every status the sample prints, the order matching, a thin report that leaves fees out,
updates and rollbacks; browser runs checked the four Payments screens and the exports against the same numbers.

## Cost Master (the inputs to every margin)

The **Profitability → Cost Master** screen holds what the margins are worked out from. The code is `lib/costs/`: `types.ts`
(the cost types, in words), `series.ts` (the arithmetic that keeps a cost's history in order), `validate.ts` (what a form
may send), `service.ts` (the changes, each in one locked transaction and written to the audit log) and `queries.ts` (what
the screen reads). The margins themselves are not on this screen: it only stores and explains costs.

**What can be entered.**

| Cost | A rupee amount means | A percentage means | Used |
|---|---|---|---|
| Product cost (COGS), per SKU or, as a fallback for SKUs with none, for everything | ₹ per unit | % of what the unit sold for, after discount | on every unit sold; a SKU's own cost first, the store-wide one only where there is none, and marked as an estimate |
| Packaging, Warehouse and handling, Other cost per order | ₹ per order | % of the order's value (items less discount) | on every order that stood |
| Shipping, Return shipping (estimates) | ₹ per order, ₹ per returned order | % of the order's value | for an order **only while no courier report gives its real charge**; the real charge replaces it |
| COD fee, Payment gateway fee (estimates) | ₹ per cash-on-delivery order, ₹ per online payment | % of the order total | for an order only while the courier or gateway report has no real figure |

A cost can apply to everything or to one sales channel (a SKU only for product cost). **Percentages are stored as percentages**
(2.5 means 2.5%), never as fractions. A cost you haven't set is **left out and said to be left out**, never counted as zero.

**A cost has a history.** Each cost is a series of periods (one per stretch of days) that never overlap, so "what applied on
this day" always has one answer. "From this date the cost is X" gives every day from that date to the next change the new
amount and leaves earlier days alone; it never rewrites history. A first cost can hold **from the start** (stored as 2000-01-01),
which covers every order however old; a change normally starts **today**, so last month's orders keep last month's cost.
Correcting a mistake means setting the cost from the day the period began, which changes that period in place. Removing a
period leaves those days with no cost until one is set. The rule that picks between several matching costs is: the SKU's
own first, then the sales channel's, then the store-wide cost; within one of those, the period that covers the day.

**Product costs from Shopify.** The products file (**Import product costs**, or Import Center → Shopify → Products) is Shopify's
"Export products" CSV, read for one column: *Cost per item* (also recognised as Variant cost, Unit cost, Cost price, COGS), tied to
sales by *Variant SKU*, never by name. A SKU with no cost yet gets it from the start; a SKU whose cost is different gets a **new
period from the day of the import**; the same cost again changes nothing; a blank cost is "not reported" and never blanks or
zeroes an existing one. Rows of extra images (no SKU) are ignored. A SKU Excel has turned into `1.2E+12`, a cost with no SKU and a
negative cost are rejected at review with the reason; a cost of 0 is a warning, since it counts the item as free. The same SKU
twice with different costs keeps the first and reports the clash. Rolling the import back removes the periods it created and
puts back the ones it ended; it is refused while a later import changed the same costs.

**Expenses** (rent, salaries, software, a photoshoot): one-off on a date, or **monthly** from a start date to an optional end
date. Each is marked a *fixed overhead* or *other*. The P&L takes them off contribution; a monthly amount is spread evenly
over the days of each month, so a half month carries half the rent.

**Who may change them.** Anyone with *Profitability* can see the screen; changing costs and expenses needs the **Costs and
expenses** permission (Owner, Admin and Finance have it; a custom role can be given it). Every change is in the audit log and
the activity feed in words ("Set the product cost of PEN-GEL-BLU to ₹70 per unit from 13 Nov 2026"). Costs can be exported
as CSV or Excel (product costs, the full history, expenses).

**GST.** Enter product costs without GST if you claim the GST back. The Revenue screen's net revenue includes the GST in your
prices (see above); the margin screens say so next to the margin rather than hide it.

**What isn't here yet.** Reverse-logistics cost of customer returns after delivery (no report carries it), a cost that depends on
weight or zone, supplier price lists, and landed-cost allocation of freight on purchases.

**How this is verified.** `lib/costs/series.test.ts` checks the history arithmetic against a model, across thousands of random
changes (no overlap, nothing outside the span changes, the span gets the new amount). `npm run test:db` imports a made-up
products file through the real pipeline and checks every period, the ledger, updates, thinner files and rollbacks; changes the
costs through the service as people with and without the permission; makes two people edit one cost at once; and compares what
Cost Master lists for the sample shop with sales worked out from the generated orders. A browser run drove every form.

## Live profitability metrics (exact rules)

Source: the orders, the courier's and the gateway's reports and the ad reports already imported, plus [Cost Master](#cost-master-the-inputs-to-every-margin).
The SQL is `lib/metrics/profitability.ts`, the statement that decides what each line is and how far to trust it
`lib/metrics/profit-statement.ts`, the tiles `lib/metrics/profit-kpis.ts`, the arithmetic of expenses `lib/costs/expenses.ts`, and the
wording shown on screens and in exports `PROFIT_DEFINITIONS` in `lib/metrics/definitions.ts`.

**The cohort.** The orders **placed in the period** (on the day, in the business's time zone) are the cohort. Each order is given what
it earned and what it cost; the period's figures are the sum over its orders, so every screen and export agrees by construction. A
parcel or a payment is tied to its order when the figures are worked out (by the order number the report names, or by Shopify's order
id, or by the payment reference Shopify prints), each to one order, so it doesn't matter which file was imported first. Marketing is a
figure for the days of the period and is **not** shared among orders.

| Line | Rule |
|---|---|
| Net revenue | Shopify's net revenue of the orders that stood (see the sales rules above; it includes the GST in prices) |
| Orders that came back (RTO) | The net revenue of orders whose parcel is returned to origin in the shipments report: Shopify still counts them, but the money was never kept. Shown only when a shipments report is imported |
| Revenue kept | Net revenue − the orders that came back |
| Product cost | For each unit kept: the SKU's cost on the day the order was placed (Cost Master); a store-wide cost only for a SKU with none, marked Estimated. An order that came back has none (its goods are assumed back in stock), nor has a cancelled order |
| Packaging, warehouse, other | The Cost Master rule on that day (the sales channel's own, else the store-wide one), on every order that stood, returned orders included |
| Shipping | What the courier charged for the order's parcels (the report's total for each, so the COD fee is in it), else the Shipping estimate (+ the COD fee estimate for a cash-on-delivery order). An order with neither is **left out and counted**, never taken as free |
| Cost of orders that came back | The same for orders that came back: the charges out and back, else the estimates (+ the return-shipping estimate) |
| Payment fees | The gateway's fee + the GST on it for the order's successful payment, else the payment-fee estimate for an order paid online; none for cash on delivery |
| Contribution before marketing | Revenue kept − every cost above that is known |
| Marketing | All ad spend (Meta + Google) over the days of the period |
| Contribution | Contribution before marketing − marketing. **Not profit**: fixed expenses haven't been taken off |
| Contribution margin | Contribution ÷ revenue kept |
| Break-even ROAS | Revenue kept ÷ contribution before marketing, when that is positive: the return on ad spend at which ads use up all of it |
| Operating profit | Contribution − fixed and other expenses (monthly ones spread evenly over each month's days), before tax, interest and depreciation. Not worked out until some expense is entered |

**By product.** An order's revenue and its packaging, shipping, return and payment costs are shared among its lines in proportion to what each
line sold for; a line's own product cost goes to it alone. A cancelled order has no revenue or product cost, but what it still cost (a gateway
fee, a parcel that went out) goes to its products, so **the products add up to the same totals as the orders**. The Product Profitability
screen is before marketing.

**Honesty rules.** Every line is *Actual* (read from a report), *Calculated*, *Estimated* (a Cost Master rule stands in where no report has the
figure), *Partial* (known for some orders only) or *Missing* (nothing to go on: left out, shown as a dash, and listed). The contribution is
**Partial** whenever a cost that matters is missing or partly known, and says which; the unset packaging and handling costs are listed but don't
alone make it Partial. While no SKU that sold has a product cost, the contribution, margin, break-even ROAS, per-order and operating-profit tiles show nothing and ask for the costs (a margin would only repeat the revenue, however it were labelled); the walk below them still shows every line. A change against another period is shown only when both are whole. The RTO adjustment says when orders have no parcel in
the report yet. GST is shown apart: if prices include it, the true margin is lower by about that much.

**How these are verified.** `lib/samples/costs.ts` writes the order-by-order logic out again in plain TypeScript for the sample shop, with a made-up
set of costs (a product cost that rises on 1 Oct, packaging that goes up on 15 Oct, a channel that needs none, percentage and estimate rules,
four expenses). `npm run test:db` imports the sample orders, parcels, payments and ad spend through the real pipeline and checks every figure of
the summary for ten periods (including the days a cost changes), by day, by payment type and by product, the statements, the months, and the three
exports (workbooks recomputed from their formulas) against it; and checks what happens with no shipments report, no payments report, no costs and
only a store-wide product cost. A browser run compared every tile, statement line, table and download with the same figures.

## RTO risk (exact rules)

`lib/metrics/rto-risk.ts`. Parcels with a known outcome only (delivered, or returned to origin). For an order: chance = the share of earlier parcels with the same payment type and pincode that came back, pulled toward the same payment type's rate in the state, then toward the payment type's overall rate, then toward the overall rate; a broader rate counts as 10 parcels of evidence, so a pincode with 2 parcels cannot claim 100%. The score says its level (pincode, state, payment type or overall) and the parcels it rests on. Accuracy is measured by fitting on the older 70% of dated parcels and scoring the newest 30%, then comparing the return rate of the riskiest fifth and the safest fifth with the overall rate; with fewer than 100 dated parcels no accuracy is claimed. The orders listed are cash-on-delivery orders that stood, in the last 14 days the imported orders reach.

## Customer cohorts (exact rules)

`lib/metrics/cohorts.ts`. A customer is in the cohort of the month (business time zone) of their first order that was not cancelled; buyers with no email or phone are not customers and are counted apart. Cell (cohort, k) = customers who ordered in the k-th month after the first, divided by the cohort size; month 0 is always 100%. Paid per customer = the sum of (order total − refunded amount) over the cohort's orders up to month k, divided by the cohort size (GST and shipping included: sales, not profit). The second-order rate counts customers whose second order was within 60 (or 90) days of the first, shown only when the cohort's last day plus 60 (or 90) days has passed. Months that are not over are dashes.

## Monthly P&L (exact rules)

The Monthly P&L (Profitability, Monthly P&L) is the layout the business keeps its own workbook in. The arithmetic is `lib/metrics/monthly-pnl.ts`, the bills are `lib/costs/monthly.ts` and the lines are `lib/costs/monthly-lines.ts`.

| Line | Rule | Status |
|---|---|---|
| Orders | Orders in the month that were not cancelled | Counted |
| Gross product sales, engraving and personalization, discounts, cancellations, refunds, delivery fee | Shopify's amounts (which include GST) divided by 1.18. Order lines named "Personalization…" or "Engraving…" are taken out of goods sold and shown as their own line | Calculated (assumes 18% GST included in prices) |
| Total revenue (ex-GST) | Gross − discounts − cancelled − refunds + delivery fee | Calculated |
| Memo: GST | The same amounts incl. GST less ex-GST | Calculated |
| Each cost line | The bill typed in for the month, ex-GST. No bill: a dash, never zero. Meta and Google: the platform's spend for the month when no bill is entered | Actual (bill) or † platform |
| Section total | Adds only the lines that have a figure, and says how many of its lines that is | |
| Net result before COGS | Revenue − shipment − fulfilment − gateway − marketing − fixed. Partial (*) while any whole section has no figure | Calculated / Partial |
| Net profit | Net result − product cost. Missing until the month's product cost is entered | |
| % of revenue | Each line's Total ÷ the Total revenue | |

**Plan against actual.** The plan (Monthly plan screen) is planned orders, planned average order value ex-GST and optionally planned marketing as a percent of revenue, per month. Orders: plan against orders not cancelled. Gross order value: orders × average order value against gross product sales ex-GST (engraving apart). Marketing: planned percent against marketing cost ÷ total revenue, only where the month's marketing cost has a figure. Difference = actual − plan; percent = difference ÷ plan. A month with no plan is not compared.

A shared invoice is stored as the whole invoice and the percent that belongs to this brand; the line's amount is the total times the percent, rounded to the paisa.

## Reconciliation and data quality (exact rules)

**Reconciliation** (`lib/metrics/reconciliation.ts`, **Data → Reconciliation**) sets Shopify's orders beside the courier's parcels and the gateway's
payments for a period, and shows every place they disagree. **It never forces the three to agree**: a count that disagrees is a finding, with the
records behind it. The orders placed in the period are the cohort; each is tied to its parcels (by the order number the report names, or Shopify's order
id) and its successful payments (by the order number, or the payment reference Shopify prints), each parcel and payment to one order, when the figures are
worked out, so it doesn't matter which file came first. Parcels and payments with no order *at all* (in any period) are found from their own side.

| Gap | Rule | Needs |
|---|---|---|
| Orders with no parcel | Orders that stood with no parcel that wasn't itself cancelled | shipments report |
| Cancelled orders that have a parcel | Orders cancelled in Shopify with a parcel that wasn't cancelled | shipments report |
| Cash collected that differs | Delivered cash-on-delivery orders whose collected cash is more than ₹1 from the order total | shipments report |
| Parcels with no order | Parcels picked up in the period whose order isn't in the imported orders, or that name none | shipments report |
| Paid-online orders with no payment | Orders that stood, paid online per Shopify, with no successful payment | payments report |
| Cancelled orders that were paid | Cancelled orders with a successful payment and less than that recorded as refunded (a refund may be due) | payments report |
| Orders with more than one successful payment | Two or more | payments report |
| Payments that differ from the order | Prepaid orders with one successful payment more than ₹1 from the order total | payments report |
| Payments with no order | Successful payments made in the period that no imported order carries the reference of | payments report |

A gap needing a report that hasn't been imported is not checked, and the screen says so. A gap is something to look at, not always an error (a recent
order may not have shipped yet; a payment may fall outside the period the report covers). The export lists every gap row.

**Data quality** (`lib/metrics/data-quality.ts`, **Data → Data Quality**) checks everything imported, not only a period. Each check says how many
records have the problem out of how many were looked at, why it matters, what to do and a few examples; a check that passes is shown too.

| Area | Checks |
|---|---|
| Orders | line items with no SKU (can't get a product cost); orders with no email or phone (not counted as customers); no shipping state; payment method blank or not recognised; a total of zero; an order number used twice |
| Shipments | no order named; no courier charge (not counted as free); delivered with no delivery date; no order in Shopify's export |
| Payments | successful with no fee; no order in Shopify's export; pending for more than seven days |
| Reports | days between the first and last imported day that no file covered, for orders, ad reports, shipments and transactions |
| Costs | SKUs that sold with no product cost today; no expense entered |

It also lists the latest imports with the rows each rejected, saw twice or warned about, in the importer's own words. Nothing is changed or deleted from there.

**How these are verified.** `npm run test:db` imports the sample orders, parcels and payments through the real pipeline and checks every count against
what the generated records say, then breaks the data on purpose (a payment of the wrong amount, a second payment, a cancelled order that was paid, a
parcel and a payment for orders Shopify never sent, parcels with no order or charge, lines with no SKU, a repeated order number, old pending payments, a
gap between two order files) and checks that each is found exactly once and nowhere else. A browser run did the same through the screens and the export.

## Inventory (exact rules)

Source: `lib/inventory/analysis.ts` (every rule below, pure), `lib/inventory/data.ts` (what is read), the importers in `lib/imports/definitions/stock.ts`.

**The count.** A stock file is a snapshot: one row per SKU, place and day. Shopify's Inventory export (Products → Inventory → Export) gives Available, Committed, Unavailable, Incoming and On hand
for each variant and location; a variant the store doesn't count is written "not stocked" and is left out (it says nothing about stock). Prozo's stock report is read from its best-guess column
names; the mapping step lets you match them. A file with no date column is dated the day it was imported (in the business's time zone); a later file never overwrites an earlier day, so history is
kept; a second file for the same day replaces that day's figures (and a rollback puts them back exactly). A quantity a file doesn't carry is "not reported" (blank), never zero.
A count dated after today is refused when the file is checked (it would become "the latest count" and hide every real one after it; the usual cause is a day and month read the wrong way round),
and a quantity above 100,000,000 is refused as a barcode or phone number in the wrong column. A file with no date column gets one day for the whole import, even if it loads across midnight.

**Which count the screens use.** Only one: the source whose latest count is most recent (Prozo's, the warehouse's own count, when both are from the same day). Shopify's and Prozo's are never
added together, and the other is named on the screen as older and not used.

| Figure | Rule |
|---|---|
| Available | The file's Available, or when it gives none, on hand − committed − unavailable. Summed over a SKU's warehouses; a total is marked short when some warehouse doesn't say |
| The totals (Stock Overview) | Each total is over the SKUs that report that quantity; when none does, the tile says "not reported", never 0. A SKU counted below zero adds nothing to a total (it is not a debt against the other SKUs); the screen says how many there are, and the SKU's own row shows the figure as written |
| Stock value at cost | Units on hand (or available, when on hand isn't given; never less than zero) × the cost per unit in Cost Master today, for SKUs that have a cost; the screen says how many do. **Only for people who may see product costs** (`view.profitability`): for anyone else the costs are not loaded at all, and the tile, the columns and the cost columns of the downloads and the Inventory report are absent |
| Sales pace | Units sold on orders that stood in the latest 7 and 30 days the imported orders cover (ending on the last day they reach, not today). If any of the 30 days has no imported orders the pace is unknown and no SKU is judged |
| Days of cover | Available ÷ (units sold in 30 days ÷ 30). 0 for a SKU that sells and is out of stock; none for a SKU that sold nothing |
| Where a SKU stands | Out of stock (available ≤ 0); Running low (cover < low limit); Too much (cover > high limit); Healthy; No sales (stock, nothing sold in 30 days); Can't tell (no quantity, or pace unknown); No stock figure (it sold and no stock file lists it) |
| The limits | 14 and 90 days sort the SKUs until the business sets its own on Stock Alerts; only a limit the business sets raises an alert. Cover is compared as it is shown (rounded to a whole day), exactly as the alert compares it, so the Stock Alerts list and the alert can't disagree; cover showing exactly a limit is not past it |
| Projected stockout | Days = available ÷ units a day; the date is the day the stock was counted plus the whole days it lasts. Three paces: the lower of the 7- and 30-day pace, the 30-day pace, the higher of the two. **An estimate**: it assumes the recent pace carries on (no season, no promotion, no restock) and ignores incoming stock. Stock that would last more than ten years (3,650 days) at a pace gets no date ("More than 10 years") |

**How these are verified.** `npm run test:db` pushes the two sample stock files through the real import pipeline (created / updated / skipped rows, a "not stocked" row, bad quantities, a damaged SKU, a
second file on the same day, an earlier day kept, rollback exact), then works every SKU's stock over its warehouses, sales pace, cover, status, value and projected dates out one SKU at a time from the generated
orders and compares them with what the screens read; it checks the two-source choice, a business with no orders, the limits, the two stock alerts, and the three downloads and the Inventory report (workbook
formulas included). A browser run imported both files through the wizard and checked every screen against the files and the database. After the 2026-11-13 review the tests also cover: a count dated after
today; costs absent from the loader, each download and the report for Operations, Warehouse and a custom role without Profitability (and present for Analyst); the totals' "reported" counts and oversold
SKUs; stock lasting more than ten years; and the judge agreeing with the alerts' comparison at every tenth of a day around three sets of limits.

## Alerts (exact rules)

Source: `lib/alerts/rules.ts` (the catalog, the check and the wording), `measure.ts` (the figures), `evaluate.ts` (opening and closing alerts).

An alert is a **threshold you set on a figure a screen already shows**. Nothing is checked until a threshold is set, and the app suggests none (the box
shows an example number, not a recommendation). Each figure is taken from the same loader the screen uses, so an alert and its screen cannot disagree.

| Alert | Figure | Window | Crossed when |
|---|---|---|---|
| Net revenue falls | Net revenue (Revenue) | latest 7 days of orders, against the 7 before | the fall is more than the threshold (a percent) |
| Cancellation rate | Cancelled orders ÷ orders placed (Orders) | latest 7 days of orders | above the threshold |
| Ad spend rises | Meta + Google spend (Channel Performance) | latest 7 days the ad reports cover, against the 7 before | the rise is more than the threshold |
| MER | Shopify net revenue ÷ ad spend | latest 7 days the orders and the ad reports share | below the threshold |
| CAC | Ad spend ÷ first-time customers | latest 30 days the orders and the ad reports share | above the threshold (rupees) |
| RTO rate | Returned ÷ journeys ended (RTO) | latest 30 days of pickups | above the threshold |
| Payment success rate | Successful ÷ (successful + failed + backed out) | latest 7 days of payments | below the threshold |
| Gateway fee rate | Fees with GST ÷ collected | latest 30 days of payments | above the threshold |
| Contribution margin | Contribution ÷ revenue kept (Contribution Margin) | latest 30 days of orders | below the threshold (0 is allowed: "when it goes negative") |
| Lowest stock cover | The fewest days of stock any SKU has (Stock Alerts) | latest stock count, sales over the latest 30 days of orders | below the threshold (days) |
| Most stock cover | The most days of stock any SKU has, among those that sold | latest stock count, sales over the latest 30 days of orders | above the threshold (days) |
| Data age | Days from the last day a source has figures for to today, for Shopify, Meta, Google, Prozo, PayU and the stock count separately | n/a | more than the threshold (whole days) |

**The window ends on the last day the files cover, not on today.** A week with no file would otherwise read as a week with no sales. The data-age alert is
what says a file is old. A blended figure (MER, CAC) uses the days both the orders and the ad reports cover, and the ad reports of the platforms that have a
file (the same rule the Channel Performance screen uses).

**An alert is never raised or closed from a figure that can't be trusted.** If the screen labels the figure Partial or Missing (a day in the window with no
file, a missing cost, no earlier period to compare with), the alert is "Not checked", says why, and an alert already open stays open exactly as it was. An
Estimated figure is checked, and the alert carries the label. A fall or rise needs both periods whole.

**The check and the wording agree.** The figure is rounded as it is shown (a percent to a tenth, a ratio to a hundredth, rupees and days whole) before it is
compared, and a figure on the line itself is not over it. An alert states what was measured, over which days, what it came to and the threshold, and never
guesses a cause: *"Payment success rate for 25–31 Oct 2026 was 87.2%, below your threshold of 90%."*

**Lifecycle.** The first check that finds a figure over its threshold opens one alert for it (one per source for data age). While it stays over, that alert
stays open with the latest wording and keeps the time it was raised. The first check that finds it back inside closes it, saying so; removing the threshold
closes it with that reason. Crossing again later is a new alert. Checks run when a file is imported or rolled back, when a threshold changes, when the Alerts
screen opens and, while the worker is running, every 15 minutes; they take a per-business lock and the database allows one open alert per rule and thing.

**Who sees what.** Each alert needs the dashboard its figure is on (Revenue, Orders, Marketing, Operations, Payments, Profitability; data age needs only
Alerts). A person sees, counts and downloads only the alerts their role allows, and can set a threshold only if they hold Alert thresholds and can see the figure.

**How these are verified.** `npm run test:db` imports the sample files through the real pipeline and compares each alert's figure with the generated records
(net revenue, cancellation rate, spend, MER, payment success, RTO) or with the screen's own tile for the same days (CAC, fee rate, margin); sets thresholds on
the wrong side and checks the exact wording; keeps, rewords, closes and reopens alerts; rolls the ad files back and checks the open MER alert is left alone;
checks who sees which alert, the downloads, and six checks at once opening each alert once. A browser run did the same through the screen.

**Checks take turns.** In one program (the web app, or the worker) only one check runs at a time; the others wait in a line holding no database connection. A check holds one
connection for its whole transaction and needs more to measure with, so twenty started together used to be able to take every connection in the pool and stall every query in
the app. Between programs the advisory lock still makes them take turns. Tested: twenty checks at once finish, another query is answered meanwhile, and a check that fails
doesn't hold up the ones behind it. Both stock rules read one load of the inventory per check.

## Reports (exact rules)

Source: `lib/reports/catalog.ts` (which report holds which sheets), `build.ts` (the workbook and its notes), `app/api/reports/[id]` (the download).

A report is **one Excel workbook made of exports that belong together**, for the dates chosen in the header. Every sheet is the export of the same name, built by the
same code as the screen's Export menu, so a sheet is exactly what the screen shows, with the same live formulas (totals and derived columns recalculate when a
figure is edited). A last sheet, *About this report*, says what is in it, for which dates, who made it, how far each kind of imported file reaches, what is
missing, and how each figure is worked out.

| Report | Sheets |
|---|---|
| Daily business report | Daily revenue, Daily ad spend, Contribution by day |
| Marketing report | Daily ad spend, Meta campaigns, Google campaigns |
| Product report | Revenue by product, Product profitability |
| Shipping and RTO report | Shipping by courier, Shipping by state |
| Payments report | Payments by mode, Refunds, Payouts |
| Profit and loss report | Profit and loss, Contribution by day, Product profitability |
| Inventory report | Stock levels, SKU analysis, Stockout forecast |
| Data trust report | Reconciliation gaps |

**Only what the person may see.** Each sheet needs the permission of the export it is (Revenue, Marketing, Operations, Payments, Profitability, Data quality), and the
report as a whole needs Reports. A role that can't see a sheet gets the report without it, and the About sheet says which sheet was left out. A role that can see no
sheet of a report is not offered it and is refused if it asks (403). A report never holds a list of every order, customer, parcel or payment, and never the cost setup.

**Missing data is said, not hidden.** For each kind of file the report stands on (Shopify orders, ad reports, Prozo shipments, PayU payments) the About sheet says the
days it was imported for and whether that covers every day chosen; if it doesn't, it names the days with nothing and says the figures are partial; if nothing was ever
imported it says so. The Reports screen shows the same, for the dates chosen, beside each report. A sheet over the workbook's row limit is left out with the reason and
where its CSV is. The **Inventory report** is the exception to "the days chosen": a stock count has no period, and sales pace is measured over the latest 30 days the orders
cover whatever dates are chosen, so its notes say when the stock was counted and which days the pace was measured over (or why it isn't known), rather than judging the orders
against dates its sheets don't use. Its cost columns are there only for someone who may see profitability. Downloads are in the activity log ("Downloaded the Daily business report for 2026-10-01 to 2026-10-31 (3 sheets)"), and a download of sample data
carries `SAMPLE-` in its file name and says so on its About sheet.

**How these are verified.** `npm run test:db` builds every report from the sample files imported through the real pipeline, checks each workbook's formulas all
work out, that the sheet totals equal the generated records' own (net revenue, orders, ad spend, payment attempts and successes), that a role gets exactly its
sheets and is told what was left out (with no figure from a left-out sheet anywhere in the file), what is said when the dates run past the files, are outside
them or nothing is imported, and what is done with a sheet that is too long. A browser run downloaded each report as an Owner, Finance, Operations and an Analyst
and read the workbooks' sheets and About sheets.

## Data statuses and source checks (exact rules)

Every important figure carries one of seven statuses (`lib/data-status.ts`). The label says how far the number can be trusted and why.

| Status | Meaning | Can it be shown for a figure that is... |
|---|---|---|
| **Verified** | Compared with the source system's own report for exactly this period, and the two agree | only one that was Actual or Calculated |
| **Actual** | Read straight from an imported report or an API read | |
| **Calculated** | Worked out from imported data with a documented formula | |
| **Estimated** | A Cost Master rule or a projection stands in for a figure no report carries | never Verified |
| **Partial** | Some of what it needs is missing (the imports cover only part of the period) | never Verified |
| **Missing** | Nothing to go on | never Verified |
| **Mismatch** | Compared with the source's own report and they disagree | |

A total built from parts takes the worst of them: any Missing, Mismatch or Partial part makes it Partial; any Estimated part makes it Estimated.
Alerts trust Verified, Actual, Calculated and Estimated figures; a Mismatch or Partial figure is "unchecked" and opens no alert.

**Source check** (Data, Source check; `lib/reconciliation/source-check.ts`). A person enters the totals of Shopify's *Sales over time* report for a period
(Orders, Total sales, Shipping charges, Taxes, Returns). The dashboard works out the same four figures from its orders, counting **every order placed in the
period, cancelled ones included** (Shopify's report counts them, and an unpaid cancelled order has no refund to take it out):

| Figure | Dashboard | Shopify report | Tolerance |
|---|---|---|---|
| Orders placed | orders placed | Orders | exact |
| Sales before shipping, refunds and cancellations (tax included) | Σ unit price × quantity − discounts | Total sales − Shipping charges + Returns (the refunds put back) | ₹1 |
| Shipping charged | Σ shipping | Shipping charges | ₹1 |
| Taxes charged | Σ tax | Taxes | ₹1 |

Not compared, because the two systems book them differently: cancellations and refunds (Shopify books a refund on the day it was made, the dashboard on the day
the order was placed), and gross revenue and discounts as separate figures (in a store whose prices include tax, Shopify's gross sales and discounts leave the
tax out and the dashboard's include it). A check needs the period to have ended and the imported orders to cover all of it. It applies to a screen only when the
screen's period is **exactly** the checked one, and only while the dashboard still gives the values that were compared (an import, a rollback or an edit since
makes it "out of date", and the label goes). Today the Orders placed tile takes the label.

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
