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
