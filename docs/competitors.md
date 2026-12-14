# Is there already a system like this?

Short answer: **parts of it exist everywhere, the whole combination for an Indian D2C brand mostly does not.** This is from a web search on 14 Dec 2026. Most pages found are written by the vendors themselves, so read their claims as positioning, not as independent proof. Prices are as quoted on those pages and may be out of date.

## Who is close

| Product | What it is | Where it overlaps | Where this app differs |
|---|---|---|---|
| [Triple Whale](https://www.capterra.in/software/1045686/triple-whale) | Shopify-native ecommerce dashboard: pixel attribution, profit, creative analytics, AI assistant | Blended revenue, ad spend, MER/ROAS, attribution | Priced by revenue in USD, aimed at global brands; no COD/RTO/courier view (BooleanMaths's own comparison concedes it has the stronger AI assistant and more integrations) |
| [BooleanMaths](https://booleanmaths.com/resources/triple-whale-vs-booleanmaths) | India-focused attribution and profit app for Shopify, INR pricing by order volume | RTO tracking, COD-aware P&L, CAPI attribution | Closest competitor for India. Attribution-led; this app adds the call list, delivery promise, COD cash ageing, duplicate orders and traceable imports with rollback |
| [Polar Analytics](https://www.polaranalytics.com/post/best-dtc-analytics-tools), Northbeam, ThoughtMetric, TrueProfit | Warehouse-style DTC analytics, attribution, profit, LTV | Cohorts, LTV, profit | Global tools in USD (one roundup quotes Polar near $300 a month, unverified); no India courier, COD or GoKwik data |
| Lifetimely, Shopify's own analytics | LTV and cohorts; built-in sales dashboards | Customer and repeat metrics | Surface-level for ads, shipping and payments |
| [GoKwik](https://www.clickpost.ai/blog/rto-reduction-tools), ClickPost, Shiprocket | Checkout, COD risk scoring, shipping and RTO tools | RTO and COD risk | They act at checkout or shipping; they are not a cross-source analytics layer. This app reads their reports (it already reads GoKwik's) |
| [KwikEngage](https://apps.shopify.com/kwikengage), Zoko, Bitespeed | WhatsApp cart recovery and campaigns (KwikEngage listed at about $40 a month) | Automated cart recovery by message | They send messages; none of the results showed a human calling queue with outcomes tied back to orders. This app's Sales calls list does that |

## What this app has that the search did not show elsewhere in one place

- One dashboard across Shopify, Meta, Google, Prozo, PayU, GoKwik and Clarity, every figure labelled actual, calculated or partial, with each import traceable and reversible.
- India operations: delivery promise by courier and zone, COD cash waiting, RTO risk scored from your own parcels, pincodes that return most.
- A sales call list built from abandoned carts that removes people once they order, and duplicate-order detection.
- It runs on your own computer; the data stays with you.

## What the others have that this app lacks (honest gaps)

- Pixel-based and server-side attribution (Triple Whale, BooleanMaths): this app uses order last/first-visit data and platform reports, not its own pixel.
- Creative-level ad analytics and a stronger AI assistant.
- Live ad-platform connections for Meta, Google Ads and GA4 (here they are files until the approvals are done).
- Billing, multi-brand agency features, and a managed hosted service.

## Search gaps

Nothing was found on Peel, Datadrew, Bik, WebEngage or Interakt, and no source showed a calling-team workflow in any WhatsApp tool. Before any pricing or positioning decision, check the vendors directly.

## Logos used in the app

Service logos (Shopify, Meta, Google Ads, Google Analytics, WhatsApp) come from the open simple-icons set; GoKwik, Prozo and PayU marks were downloaded from their own websites into `public/logos/`. They appear only to say which service a screen reads from, on a neutral white tile. Each owner's brand rules apply: if any owner asks, remove their file from `public/logos/` and the entry in `components/brand/SourceLogo.tsx`. Microsoft Clarity and Proship show a letter instead.
