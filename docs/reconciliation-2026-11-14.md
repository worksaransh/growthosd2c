# Checking the real data against its source (2026-11-14)

What was compared, how, what matched, what didn't, and what could not be checked. Nothing here was invented or estimated: every figure below came from Shopify's own analytics, the imported file, or the database, and the method for each is stated so it can be repeated.

Two Shopify stores are involved, and they are different stores:

| Brand in the app | Shopify store | How its orders arrived | Orders held |
|---|---|---|---|
| **LUXOR CRAYOLA** | `crayolaindia` (luxorcrayola.com), the store this session's Shopify connector can read | Settings, Connections (read-only, every 15 minutes) | 148, from 17 Sep to 13 Nov 2026 |
| **Luxor parker** | the Parker store (order numbers `#1001` to `#2229`) | the file `orders_export_1.csv`, imported on 6 Nov 2026 | 1,229, from 13 Jun to 6 Nov 2026 |

The two share no Shopify order id, so they are not the same store. The connector in this session can read only the Crayola store.

## A. LUXOR CRAYOLA: the dashboard against Shopify's own Sales report

**Method.** Shopify's report: ShopifyQL `FROM sales SHOW orders, gross_sales, discounts, sales_reversals, net_sales, shipping_charges, taxes, total_sales` for 17 Sep to 13 Nov 2026, in total and by day (the store's time zone is IST, as is the app's). The dashboard: the app's own sales code (`salesSummary`, `salesByDay`) run on the real database, read-only, for the same days. The comparison was also made day by day (58 days).

**Result: everything that can be compared agrees to the paisa.**

| Figure | Dashboard | Shopify | Difference | Why |
|---|---|---|---|---|
| Orders placed | 144 | 144 | 0 | |
| Sales before shipping, tax included (gross less discounts) | ₹95,530.20 | total sales ₹1,07,159.20 less shipping ₹11,629 = ₹95,530.20 | 0 | |
| Shipping charged, all orders | ₹11,629 | ₹11,629 | 0 | the dashboard's own "Shipping" tile is ₹11,530: it leaves out the cancelled order below |
| Taxes, all orders | ₹16,331.25 | ₹16,331.25 | 0 | the tile says ₹16,287.16 for the same reason |
| Returns (refunds) in the period | ₹0 | ₹0 | 0 | |

**One definition difference, not an error.** Order `#1304` was placed on 27 Oct (₹289 in all: ₹190 of goods and ₹99 shipping, with ₹44.09 of tax inside the total), payment pending, and **cancelled in Shopify on 28 Oct** (checked in Shopify directly: `cancelledAt` is set, reason Other). Shopify's Sales report still counts it. The dashboard takes a cancelled order out in full, as its definition says, so its net revenue (₹95,340.20) is ₹190 below Shopify's equivalent (₹95,530.20) and its Shipping and Taxes tiles are ₹99 and ₹44.09 lower. Every one of those gaps is exactly that one order.

**What was not compared, and why.**
- Gross revenue and Discounts as separate figures: in a store whose prices include tax, Shopify's gross sales and discounts leave the tax out, and the dashboard's include it. Only their difference (sales before shipping, above) is comparable.
- Refunds and cancellations: Shopify books a refund on the day it was made; the dashboard on the day the order was placed.

**A gap in what the app holds (it is labelled, not hidden).** The app holds only the last 60 days of orders. This is what Shopify allows without the *read all orders* permission, and the data fit it exactly (the first order held is 17 Sep; Shopify's own report has orders on 8 to 14 Sep that the app does not hold); whether the key has that permission was not checked in the Shopify admin. Shopify's report shows 2 to 6 orders a day on 8 to 14 Sep that the app does not have, and a ₹630 return on 16 Sep for an order placed before the window. The screens correctly say "Partial period" for any range that starts before 17 Sep. Granting `read_all_orders` on the Shopify app (a new version, approved on the store) and reading again, or importing Shopify's export file for the earlier months, closes it.

**Not recorded in the app.** A "Verified" label is a person's sign-off, so this comparison was not entered into Data, Source check on anyone's behalf. To turn it into a recorded check, open Data, Source check, choose 17 Sep 2026 to 13 Nov 2026 and enter Shopify's totals: Orders 144, Total sales 107159.20, Shipping charges 11629, Taxes 16331.25, Returns 0. All four figures should show Verified.

## B. Luxor parker: the 1,229 orders against the file they came from

**Method.** The stored file (`orders_export_1.csv`, 1,454 rows, 79 columns) was read with a plain CSV parser, independently of the importer, grouped by order name, and its totals compared with the `orders` and `order_items` tables for the brand. Read-only.

| Figure | File | Database | Difference |
|---|---|---|---|
| Orders | 1,229 | 1,229 | 0 |
| Total | ₹11,38,543.00 | ₹11,38,543.00 | 0 |
| Subtotal | ₹10,15,094.00 | ₹10,15,094.00 | 0 |
| Shipping | ₹1,23,449.00 | ₹1,23,449.00 | 0 |
| Taxes | ₹1,72,155.32 | ₹1,72,155.32 | 0 |
| Discounts | ₹29,151.00 | ₹29,151.00 | 0 |
| Refunded | ₹12,644.00 | ₹12,644.00 | 0 |
| Cancelled orders | 112 | 112 | 0 |
| Payment status (paid / pending / voided / refunded / partly refunded) | 857 / 321 / 37 / 12 / 2 | 857 / 321 / 37 / 12 / 2 | 0 |
| Line items: units | 1,584 | 1,581 | **−3** |
| Line items: price × quantity | ₹10,44,245.00 | ₹10,42,627.00 | **−₹1,618.00** |

**A real defect, found by this check and fixed (commit `e83f185`).** Three line items were missing: `#1843` (a ₹829 gift set), `#1536` (a ₹539 gift set) and `#1259` (a ₹250 personalization charge). Each was a second line of the same product inside one order. The importer's in-file duplicate check compared whole rows, found the second line identical to the first and dropped it ("Duplicate of row N"). That the lines are real is proved by the orders' own subtotals: for `#1843`, the three lines add up to ₹1,908, less the ₹79 discount is ₹1,829, which is the order's Subtotal; without the dropped line it would be ₹1,000. The order totals, refunds and statuses were never affected, but gross revenue, units and the product screens were short by ₹1,618 and 3 units (0.16 %).

**To restore the three lines in the real data** (not done, because it changes production data): after the app is updated, import `orders_export_1.csv` again with *Update it*. Orders whose lines changed are rewritten and the import can be rolled back exactly.

**Blocked: Shopify's official report for the Parker store.** The connector available in this session reads only the Crayola store; switching it would revoke that authorization and needs a new sign-in by the store's owner, so it was not touched. To check the Parker orders against Shopify's own figures, either (1) in the Parker store's Shopify admin open Analytics, Reports, Sales over time for 13 Jun to 5 Nov 2026 and enter the totals on Data, Source check (switch to the Parker brand first), or (2) connect the Parker store's own app key under Settings, Connections for that brand. Until then the Parker orders are labelled by what they are: read from a report you exported (Actual), compared with that file and found to agree except the three lines above, and **not** compared with Shopify's report (so not Verified).

## C. Where the statuses stand today

| Data | Status | Basis |
|---|---|---|
| Crayola orders, 17 Sep to 13 Nov | Actual; **comparison done, not yet recorded** | ties to Shopify's report to the paisa (above) |
| Crayola orders before 17 Sep | Missing | the key can read only 60 days |
| Parker orders, 13 Jun to 5 Nov | Actual (file ties to the database after the three-line fix is re-imported) | not compared with Shopify's report: blocked |
| Anything estimated, partial or missing | keeps that label | the app never shows these as Verified |
| Meta, Google, Prozo, PayU figures | unchanged | no real Meta, Google or PayU file has been imported; Prozo shipments (1,320 rows) and NDR (32 rows) were imported for Parker on 13 Nov and have not been checked against Prozo's own reports |
