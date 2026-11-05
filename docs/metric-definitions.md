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
| Marketing Spend | Σ ad platform spend | ad platform exports | Meta + Google | MISSING |
| CAC (blended) | Marketing Spend / New (first-time) Customers | orders w/ customer first-order flag, ad spend | Shopify (full history) + Ads | MISSING — needs full order history to know who's "new" |
| Cost per Purchase | Marketing Spend / Orders | orders, ad spend | Shopify + Ads | MISSING — distinct from CAC; one customer can order many times |
| ROAS | Attributed Revenue / Ad Spend | platform-reported conversions or attributed orders | Meta/Google (self-reported) or Shopify (attributed) | MISSING — will label clearly which definition (platform-reported vs Shopify-attributed) is shown |
| MER | Total Net Revenue / Total Marketing Spend | net revenue, total spend | Shopify + Ads | MISSING |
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
| Refunded | The refunded amount Shopify prints on the order |
| Net (an order that stood) | Gross − Discount − Refunded |
| Net (a cancelled order) | 0. The order is taken out in full, so its refund is not counted again |

**Per period** (sums over the orders placed in it):

| Metric | Rule |
|---|---|
| Gross revenue | Σ gross, every order placed (cancelled ones included) |
| Discounts | Σ discount, every order placed |
| Cancellations | Σ (gross − discount) over cancelled orders |
| Refunds | Σ refunded over orders that were **not** cancelled |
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
A period is "complete" only if the imported orders span all of it; otherwise the screen says *Partial
period* and says which days are missing, and a comparison with an incomplete earlier period shows no change
at all rather than a misleading one. "New customers" is shown as partial for a period that starts where the
imported history starts, because everybody looks new then. While a file named `SAMPLE-…` is loaded, every
screen and export says that part of what it shows is made-up sample data.

**How these are verified.** `lib/samples/shopify.ts` generates a made-up shop's orders (about 1,600 over 90
days) and works out these figures independently from the generated orders, not from the SQL. `npm run test:db`
imports that file through the real pipeline and checks every metric above, for seven periods (the whole sample,
October, September, a single day, a week, a range that starts before the data does, and one after it ends),
against those figures, and checks that a rollback puts every order back exactly. Browser runs then checked
the on-screen tiles and the exported totals against the same numbers.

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
