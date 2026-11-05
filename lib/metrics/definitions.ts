// The written definitions of the sales metrics, in one place: shown on the screens ("How this is calculated") and
// written into every export's "About this export" sheet. Keep them in step with docs/metric-definitions.md and with
// the formulas in formulas.ts and the queries in sales.ts.

export const SALES_DEFINITIONS: [label: string, definition: string][] = [
  ["Gross revenue", "The sum of unit price × quantity over every line item of every order placed in the period, before discounts, cancellations and refunds."],
  ["Discounts", "The discounts on those orders (discount codes and line discounts)."],
  ["Cancellations", "The value of orders that were cancelled (their items less their discount). A cancelled order is taken out in full, so its refund isn't counted again."],
  ["Refunds", "Refunds on orders that were not cancelled. Shopify's orders export carries the refunded amount but not the refund date, so refunds are counted on the day the order was placed."],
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
