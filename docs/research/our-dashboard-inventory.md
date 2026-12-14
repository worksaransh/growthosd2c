# What this dashboard has today (14 Dec 2026)

Built from the app's own navigation and code, not from memory. "Reads files" means the data comes from an uploaded CSV/Excel or an API read the user has connected; nothing is estimated without a label.

## Overview and tools
- **Overview**: status strip, KPI groups (revenue, marketing, profit, operations, payments), net revenue by day against the previous period, needs-attention list, data health per source, setup checklist.
- **Ask**: plain-language questions answered from the brand's own figures (needs an Anthropic key, not set yet).
- **All brands**: every brand side by side (revenue, orders, ad spend, data currency).
- **Sales calls**: abandoned-cart leads from GoKwik reports, call outcome log, call-backs, auto-drop when the buyer orders, Do-not-call status, 9 AM to 9 PM guard.
- **Confirm COD orders**: unshipped COD orders ranked by RTO risk, call outcomes.

## Sales and customers
Revenue (sales, discounts, refunds, net) · Orders (lifecycle, by payment type) · Customers (new vs returning, repeat rate, LTV, cohorts) · Products (units, revenue, stock by SKU).

## Marketing
Meta Ads · Google Ads · Channel performance (all paid side by side) · Attribution (platform-reported vs actual) · Order sources (first and last visit) · New customers nCAC and nROAS · WhatsApp and KwikEngage orders · Coupons · Campaign payback · Abandoned carts (stage, products, channel, buyer CRM: repeat abandoners, already-ordered matching) · Website traffic (GA4) · Site behaviour (Clarity rage clicks, dead clicks, errors).

## Profitability
Cost master · Contribution margin · Product profitability · P&L (each line actual, estimated or missing) · Monthly P&L · Monthly plan vs actual · Monthly costs (invoices entered by hand).

## Operations (India-specific)
Shipping · Warehouses and couriers compared · Returns, RTO, lost and drafts · Geography (states, return-heavy pincodes) · Delivery promise (SLA by courier and zone) · Duplicate orders · Delivery · RTO · **RTO risk** (score learned from own parcels, back-tested) · NDR · Returns.

## Inventory
Stock overview · SKU analysis · Stock alerts · Forecast (stockout dates).

## Payments
Transactions · Payment success · **COD cash** (collected by couriers, ageing of unpaid) · Refunds · Gateway fees.

## Data trust
Import Center (CSV/Excel, preview, review, rollback) · Import history · Data quality · **Reconciliation** (orders vs payments vs shipments, gaps shown) · Source check (compare with Shopify's own report: Verified or Mismatch).

## Platform
Reports (ready-made Excel workbooks) · Alerts (thresholds) · Users, roles (8 built-in incl. Sales, custom roles), team setup, brands (multi-brand, separate data), business settings, backups (restore-tested), connections (API keys read automatically), webhooks (Prozo/Proship), integrations map, activity log (audit), two-step sign-in, PWA install.

## Data sources wired
Shopify (API + files) · Meta Ads · Google Ads (file; API pending) · GA4 (file; service-account access pending) · Microsoft Clarity · GoKwik (orders, carts, payments, settlements, refunds) · Prozo / Proship (shipments) · PayU · KwikEngage (orders only, no sent/read/cost) .

## Known gaps in our own product (for honesty in the comparison)
No own tracking pixel or server-side event capture · no multi-touch or media-mix attribution · no creative-level ad analytics · live Meta, GA4, Google Ads connections not finished · no scheduled email reports · no hosted/billing/self-serve signup · no click-to-call or recording · no automatic WhatsApp or SMS sending · no per-caller assignment or targets · no mobile native app (PWA only).
