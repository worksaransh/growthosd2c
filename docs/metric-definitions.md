# Metric Dictionary (Draft)

Every metric in the dashboard must trace back to an entry here: formula, required source fields,
and known limitations. Status reflects what's possible **today** (no data imported yet) — this
updates as real sources arrive. Nothing below is computed yet; this is the definitional contract
the analytics engine will implement against.

| Metric | Formula | Required Fields | Source(s) | Status |
|---|---|---|---|---|
| Gross Revenue | Σ (line item price × qty) before discounts/returns | order line items | Shopify | MISSING — no data |
| Net Revenue | Gross Revenue − Discounts − Returns − Refunds − Cancellations | orders, refunds, returns | Shopify | MISSING |
| AOV | Net Revenue / Order Count | orders | Shopify | MISSING |
| Units Per Transaction (UPT) | Total Units / Order Count | order line items | Shopify | MISSING |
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
| Repeat Purchase Rate | Customers with ≥2 orders / Total Customers (in period) | customer order counts | Shopify | MISSING |
| RTO % | RTO Orders / (Delivered + RTO) Orders | shipment status | Shipping partner | MISSING |
| RTO Cost | Forward Shipping Cost + Reverse Shipping Cost for RTO'd orders | shipment cost, RTO flag | Shipping partner | MISSING |
| NDR % | NDR Orders / Total Shipped Orders | delivery attempt events | Shipping partner | MISSING |
| Return Rate | Returned Orders / Delivered Orders | returns | Shopify/Returns source | MISSING |
| Payment Success Rate | Successful Transactions / Attempted Transactions | payment transactions | Payment gateway | MISSING |
| Gateway Fee | Σ gateway-charged fee per transaction | payment settlement data | Payment gateway | MISSING |
| Days of Inventory | Available Stock / Avg Daily Sales Velocity | current stock, sales velocity | Inventory + Shopify | MISSING |
| Sell-Through Rate | Units Sold / (Opening Stock + Received) | stock movements, sales | Inventory + Shopify | MISSING |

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
