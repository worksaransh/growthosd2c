// The written definitions of the sales metrics, in one place: shown on the screens ("How this is calculated") and
// written into every export's "About this export" sheet. Keep them in step with docs/metric-definitions.md and with
// the formulas in formulas.ts and the queries in sales.ts.

export const SALES_DEFINITIONS: [label: string, definition: string][] = [
  ["Gross revenue", "The sum of unit price × quantity over every line item of every order placed in the period, before discounts, cancellations and refunds."],
  ["Discounts", "The discounts on those orders (discount codes and line discounts)."],
  ["Cancellations", "The value of orders that were cancelled (their items less their discount). A cancelled order is taken out in full, so its refund isn't counted again."],
  ["Refunds", "Refunds on orders that were not cancelled, up to what the order's items were worth after its discount. Shopify's refunded amount also covers refunded shipping and tax, which gross revenue never included, so the rest is left out rather than pushing net revenue below zero. The export carries the refunded amount but not the refund date, so refunds are counted on the day the order was placed."],
  ["Net revenue", "Gross revenue − Discounts − Cancellations − Refunds. Prices in India normally include GST, so this does too; shipping charges are not part of it."],
  ["Orders that stood", "Orders placed, less cancelled orders."],
  ["Average order value", "Net revenue ÷ orders that stood."],
  ["Units per transaction", "Units on orders that stood ÷ orders that stood."],
  ["COD share", "Orders that stood and were paid on delivery ÷ orders that stood. Whether an order is COD comes from the payment method Shopify prints."],
  ["New customers", "Buyers with no earlier order that stood in the imported history. Only as complete as the history uploaded."],
  ["Repeat customers", "Buyers in the period who have two or more orders that stood in all."],
];

export const PRODUCT_DEFINITIONS: [label: string, definition: string][] = [
  ["Product", "Order lines are grouped by SKU, or by the line item's name where a line has no SKU. Orders that were cancelled are left out."],
  ["Net of discounts", "Unit price × quantity less the line's discount. Refunds are only known per order, so they aren't taken off here."],
];

export const MARKETING_DEFINITIONS: [label: string, definition: string][] = [
  ["Ad spend", "The amount spent, as the platform reports it for each day, added up over the campaigns. A campaign imported at more than one depth (a campaign report and an ad set report) is counted once: each day uses the shallowest depth that has figures."],
  ["Click-through rate", "Clicks ÷ impressions (link clicks at Meta), worked out from the totals, not by averaging each row's own rate."],
  ["Cost per click", "Spend ÷ clicks."],
  ["Cost per 1,000 views", "Spend × 1,000 ÷ impressions."],
  ["Purchases and their value (platform-reported)", "What the platform says its ads led to, in its own attribution window and its own way of counting (Meta: purchases; Google: conversions, which can be fractions). It is the platform's claim, not Shopify's record, and both platforms can claim the same order. When a file doesn't report them they show as not reported, never as zero."],
  ["ROAS (platform-reported)", "The platform's purchase value ÷ the spend that came with it. It is not Shopify revenue."],
  ["Delivered ROAS", "Revenue that stayed ÷ ad spend. Orders whose parcel came back count as nothing; parcels still on their way (or with no shipment file yet) count at their revenue less your own return rate for that payment type, so that part is an estimate and the tile says so."],
  ["MER", "Shopify net revenue ÷ total ad spend, for the same days. It uses all revenue, so it needs no attribution."],
  ["Cost per purchase", "Total ad spend ÷ orders that stood (Shopify). Repeat buyers' orders count, so it is lower than CAC."],
  ["CAC", "Total ad spend ÷ new customers: buyers with no earlier order that stood in the imported history. Only as complete as that history."],
];

export const OPERATIONS_DEFINITIONS: [label: string, definition: string][] = [
  ["Shipments picked up", "Parcels from the courier's report, counted on the day each was picked up (in your time zone). Parcels cancelled before pickup are in the count but not in the rates."],
  ["Journey ended", "A parcel's journey has ended when it was delivered or came back to you (returned to origin, RTO). Parcels still on the way, or between delivery attempts, haven't ended it."],
  ["Delivery rate", "Delivered ÷ (delivered + returned to origin). Parcels still on the way are in neither, so the rate for the latest days moves as they arrive."],
  ["RTO rate", "Returned to origin ÷ (delivered + returned to origin). The delivery rate and the RTO rate add up to 100%."],
  ["Failed-delivery rate (NDR)", "Parcels with at least one failed delivery attempt (or failing now) ÷ parcels that weren't cancelled. A parcel can fail an attempt and still be delivered."],
  ["Average delivery time", "Mean days from pickup to delivery, over delivered parcels that have both dates."],
  ["Shipping cost", "What the courier charged: the report's total for the parcel, else freight + COD fee + return charges + other charges. Only parcels whose report carried a charge are counted, and the screen says how many that is. GST is in it only if the courier's total includes it."],
  ["Cost of returned parcels", "The charges (going out and coming back) of the parcels that came back."],
  ["COD collected, paid back, still owed", "Cash collected on delivery for COD parcels that arrived; how much of it the courier has paid back (the report has a remittance date for it); and the difference."],
];

export const PAYMENTS_DEFINITIONS: [label: string, definition: string][] = [
  ["Payment attempts", "Every payment the gateway's transaction report lists, counted on the day it was made (in your time zone): the ones that worked, the ones that failed, the ones the buyer backed out of, and the ones not yet resolved."],
  ["Payment success rate", "Successful ÷ (successful + failed + backed out). Payments still pending are in neither count until the gateway settles them one way or the other."],
  ["Collected online", "The amount of the successful payments. A payment that was later refunded or charged back is still in it: refunds and chargebacks are shown apart."],
  ["Gateway fees", "What the gateway charged on the successful payments, and the GST on it, over the payments whose report carried a fee. The screen says how many that is. A fee the report didn't give is \"not reported\", never zero."],
  ["Effective fee rate", "(Fees + GST on them) ÷ the amount collected, over the same payments. Cards cost more than UPI, so the rate moves with the mix of how people pay."],
  ["Collected, less fees", "Collected online minus the gateway's fees and the GST on them: what reaches your bank before refunds."],
  ["Refunded", "Refunds from the gateway's refund report, counted on the day they were refunded. They can be for payments made in an earlier period, so the refund rate is refunds in the period ÷ money collected in the same period."],
  ["Not yet paid out to you", "Successful payments the gateway hasn't settled to your bank yet, by the settlement date in its reports. Shown only when a report carries settlement dates."],
  ["Paid out to you", "The net amount of the payouts in the gateway's settlement report, counted on the day they were settled."],
  ["Chargebacks", "Payments the gateway's report marks as charged back or disputed."],
];

export const INVENTORY_DEFINITIONS: [label: string, definition: string][] = [
  ["Stock count", "The latest stock file imported: Shopify's Inventory export, or Prozo's stock report, whichever was counted most recently (Prozo's, the warehouse's own count, when both are from the same day). The two are never added together. A stock file carries no date of its own unless it has a date column, so a count is dated the day it was imported; older counts are kept. A count dated after today is refused: it would hide every real count after it."],
  ["Available", "What can be sold now: the file's Available quantity, or, when it gives none, on hand less what is held for orders and what is damaged. Added over a SKU's warehouses. A quantity a file doesn't give is \"not reported\", never zero; a variant a store doesn't count (\"not stocked\") says nothing about stock and is left out. In the totals, a SKU counted below zero (more sold than counted) adds nothing rather than taking away from the other SKUs, and the screen says how many there are."],
  ["Held for orders, On the way in", "Committed (reserved for orders not yet shipped) and Incoming (purchase orders and transfers on their way), as the file gives them. Incoming stock is not counted as available and is not used in any projection, because the file says nothing about when it arrives."],
  ["Stock value at cost", "Units on hand (or available, when on hand isn't given) times the cost per unit in Cost Master today, for the SKUs that have a cost. A SKU with no cost is not valued, and the screen says how many are. Shown only to people who may see product costs (Profitability)."],
  ["Sales pace", "Units sold on orders that stood (not cancelled) in the latest 7 and 30 days that imported orders cover, per SKU, matched to stock by SKU (case and spaces ignored). The days end on the last day the orders reach, not on today, so a gap in the orders is never read as sales stopping; if any of the 30 days has no imported orders the pace is unknown and no SKU is judged."],
  ["Days of cover", "Available ÷ units sold a day over the latest 30 days. A SKU that sold nothing in those 30 days has no cover to speak of (it is listed as having had no sales); one that sells and is out of stock has 0."],
  ["Where a SKU stands", "Out of stock (nothing available); Running low (cover under the low limit); Too much (cover over the high limit); Healthy (between them); No sales (stock and nothing sold in 30 days); Can't tell (no quantity in the file, or the sales pace isn't known); No stock figure (it sold in the latest 30 days but appears in no stock file). The limits are compared with the days as shown (a whole number), the same way the alerts compare them, so a SKU showing 14 days is not under a limit of 14. Until you set your own limits on Stock Alerts, 14 and 90 days sort the SKUs into groups, and nothing alerts."],
  ["Projected stockout (estimate)", "Available ÷ units a day gives the days the stock lasts, counted from the day it was counted. Three paces: the slower of the 7-day and 30-day pace, the 30-day pace, and the faster of the two. It assumes the recent pace carries on: no season, no promotion, no restock, and it ignores stock on its way in. An estimate, never a fact; a count that is days old makes it older still. Stock that would last more than ten years at a pace gets no date."],
];

export const PROFIT_DEFINITIONS: [label: string, definition: string][] = [
  ["Orders in the period", "Each order is judged on the day it was placed (in your time zone) and given what it earned and what it cost. Parcels and payments are tied to their orders by order number or Shopify's payment reference when the figures are worked out, so it doesn't matter which file was imported first."],
  ["Revenue kept", "Net revenue less the net revenue of orders whose parcel came back to you (RTO). Shopify keeps counting an order that came back, but the money was never kept, so it is taken out. Without a shipments report no order can be known to have come back."],
  ["Product cost (COGS)", "Units × the SKU's cost on the day the order was placed (Cost Master). A store-wide cost, marked as an estimate, is used only for SKUs with none. An order that came back has none: its goods return to stock (damaged or lost goods aren't tracked). Orders that were cancelled have none."],
  ["Packaging, warehouse and other costs", "Rules from Cost Master, on every order that stood (including orders that came back, which were packed and shipped)."],
  ["Shipping", "What the courier charged for the order's parcels (the report's total for each), else the Shipping estimate from Cost Master (plus the COD fee estimate for a cash-on-delivery order). An order with neither is left out and counted, never taken as free."],
  ["Cost of orders that came back", "The same for orders whose parcel came back to you: the charges going out and coming back, else the estimates (plus the return-shipping estimate)."],
  ["Payment gateway fees", "The gateway's fee and the GST on it for the order's payment, else the payment-fee estimate for an order paid online. A cash-on-delivery order has none: the courier's COD fee is in its charge."],
  ["Marketing spend", "All ad spend over the days of the period, from the Meta and Google reports. It is shown apart as Meta Ads and Google Ads under the total; a channel with no spend imported for the period is Missing, not zero, and the total then holds the other channel only. It is not shared among orders: product contribution is shown before it."],
  ["Contribution before marketing", "Revenue kept less product cost, packaging, warehouse and other costs, shipping, the cost of orders that came back and payment fees."],
  ["Contribution", "Contribution before marketing less marketing spend. It is not profit: fixed expenses haven't been taken off."],
  ["Contribution margin", "Contribution ÷ revenue kept."],
  ["Break-even ROAS", "Revenue kept ÷ contribution before marketing: the return on ad spend at which the ads use up all of the contribution. Below it, each rupee of ads loses money. It doesn't exist when the contribution before marketing isn't positive."],
  ["Product contribution", "Each product's share of an order's revenue and of its packaging, shipping, return and payment costs is in proportion to what its lines sold for; its own product cost goes to it alone. The products add up to the same totals as the orders. Marketing isn't shared out."],
  ["Operating profit", "Contribution less fixed and other expenses (Cost Master), a monthly expense spread evenly over the days of each month. Worked out only when expenses are entered, and before tax, interest and depreciation."],
  ["Data status", "Actual: read straight from a report. Calculated: worked out from those. Estimated: a Cost Master rule stands in for a figure no report carries. Partial: known for some orders only. Missing: nothing to go on, so it is left out and listed. A total is Partial whenever a cost that matters is missing or partly known."],
  ["GST", "Prices in India normally include GST, so net revenue and the contribution do too. The GST printed on the orders is shown apart: if your prices include it, that part of revenue belongs to the government and the true margin is lower by about that much."],
];
