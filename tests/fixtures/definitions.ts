// TEST-ONLY definitions, shaped like the exports they imitate, used to exercise the generic import
// engine. They are not the real importers (those arrive per source and are written against real files).
import type { ImportDefinition } from "@/lib/imports/types";

export const ORDERS_DEF: ImportDefinition = {
  source: "shopify",
  reportType: "orders",
  label: "Orders (test)",
  dateField: "created_at",
  rowKey: ["order_id", "sku"],
  fields: [
    { key: "order_id", label: "Order ID", type: "id", required: true, aliases: ["name", "order id", "order number", "order"] },
    { key: "created_at", label: "Order date", type: "datetime", required: true, aliases: ["created at", "order date", "date"] },
    { key: "sku", label: "SKU", type: "string", aliases: ["lineitem sku", "sku", "item sku"] },
    { key: "quantity", label: "Quantity", type: "integer", required: true, nonNegative: true, aliases: ["lineitem quantity", "quantity", "qty", "units"] },
    { key: "unit_price", label: "Unit price", type: "currency", nonNegative: true, aliases: ["lineitem price", "price", "unit price"] },
    { key: "total", label: "Order total", type: "currency", aliases: ["total", "order total", "grand total"] },
    { key: "financial_status", label: "Payment status", type: "string", aliases: ["financial status", "payment status"] },
    { key: "paid", label: "Paid", type: "boolean", aliases: ["paid"] },
  ],
};

export const CAMPAIGN_DEF: ImportDefinition = {
  source: "meta_ads",
  reportType: "campaign_performance",
  label: "Campaign performance (test)",
  dateField: "day",
  fields: [
    { key: "day", label: "Day", type: "date", required: true, aliases: ["day", "date", "reporting starts"] },
    { key: "campaign_name", label: "Campaign name", type: "string", required: true, aliases: ["campaign name", "campaign"] },
    { key: "amount_spent", label: "Amount spent", type: "currency", required: true, nonNegative: true, aliases: ["amount spent inr", "amount spent", "spend", "cost"] },
    { key: "impressions", label: "Impressions", type: "integer", aliases: ["impressions", "impr"] },
    { key: "clicks", label: "Clicks", type: "integer", aliases: ["link clicks", "clicks"] },
  ],
};

export const SHOPIFY_HEADERS = [
  "Name",
  "Email",
  "Financial Status",
  "Created at",
  "Lineitem quantity",
  "Lineitem name",
  "Lineitem price",
  "Lineitem sku",
  "Total",
  "Billing Name",
];

export const SHOPIFY_ROWS = [
  ["#1001", "a@example.com", "paid", "2026-09-01 14:23:45 +0530", "1", "Blue Pen", "12.50", "PEN-BLU", "125.00", "A Buyer"],
  ["#1001", "", "", "", "2", "Notebook A5", "60.00", "NB-A5", "", ""],
  ["#1002", "b@example.com", "pending", "2026-09-02 09:00:00 +0530", "3", "Eraser", "5.00", "ERA-1", "15.00", "B Buyer"],
];

export const META_HEADERS = ["Day", "Campaign name", "Amount spent (INR)", "Impressions", "Link clicks"];
