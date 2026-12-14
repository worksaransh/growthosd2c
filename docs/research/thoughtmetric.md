# ThoughtMetric (https://thoughtmetric.io) - feature inventory

Method: read-only. Pages were fetched with WebFetch (HTML converted to text and summarised by a small model), not the Chrome tools. Treat details as "as extracted"; numbers were returned verbatim but not re-checked in a browser. No sign-up, login, forms or downloads. Pages visited in 2026-12 (blog dates run to Dec 12, 2026).
Tag legend: [V] = vendor-claimed marketing copy; [D] = documented behaviour in the Help Center (more reliable, still vendor-authored). Nothing was independently verified in a live account.

## 1. What it is, target customer, markets
- "Lightweight marketing attribution for e-commerce"; platform-agnostic, claims ad platforms over-attribute to themselves. [V] https://thoughtmetric.io/
- Claims "1,200+ e-commerce brands"; G2 4.7 from 40 reviews (home page). [V] https://thoughtmetric.io/
- Customer logos: Cole Haan, Stonewall Kitchen, HoneyFund, Oroton, Sunbrella, Mount-It, LeSportsac, Naples Soap, Waterpik, Buster & Punch, Ninja MTB, SportRx, Gardening Express, Animals Matter. Three agency case studies (Providence Marketing Group, Sunbowl Systems, Impakt Results). https://thoughtmetric.io/case-studies
- Target: DTC / e-commerce marketers, founders, analysts and agencies on Shopify, WooCommerce, BigCommerce, Magento, custom HTML. Pricing in USD, US/Western-brand customer base; no India/INR references found anywhere.
- Positioning vs Triple Whale / Northbeam / Polar / Wicked Reports / Hyros / Rockerbox: simpler, cheaper, "all features included". [V] /thoughtmetric-vs-* pages.

## 2. Feature inventory (by area)

### Attribution (https://thoughtmetric.io/marketing_attribution, /docs/guides/attribution-models)
- 5 models, switchable without losing history [V]: Multi-Touch (default, proprietary, data-driven, uses pixel + survey data; formula undisclosed), First Touch, Last Touch, Position Based (40% first / 40% last / 20% middle), Linear Paid (equal credit across paid touchpoints only). [D]
- Lookback window selectable 7/14/30/60/90 days (/docs/guides/change-lookback-window). [V]
- Claims order deduplication (each order counted once across platforms). [V] /marketing_attribution; FAQ lists "Does ThoughtMetric deduplicate conversions?" and "Why fewer orders than Facebook?" (/docs/faq, answers not retrieved).
- Server-side tagging: pixel served from your own domain, claimed to bypass iOS14/ad blockers (/server_side_tagging, /docs/integrations/server-side-tagging). [V]
- Per-order "Order Profiles"/journey with touchpoints, attribution breakdown by channel/campaign, products, customer info (/customer_analytics). [V]
- Automatically classified channels [D] (/docs/guides/automatically-tracked-channels): paid (Google, Bing, Facebook, Pinterest, TikTok, Snapchat, ChatGPT Ads, AppLovin, Criteo); Email (Klaviyo, Mailchimp, Privy, HubSpot, Sendinblue, Drip, Constant Contact, or utm=email); SMS (Klaviyo SMS, Attentive, Postscript, SMSBump, Emotive, ClickSend, or utm=sms/text); Referrals; Organic Social; Organic Search (Google, Bing, Yahoo, Baidu, DuckDuckGo, Yandex); AI Search (ChatGPT, Claude, Perplexity, Grok); TikTok Shop; Affiliate Sales; Subscriptions (ReCharge, Bold); Point of Sale; Direct; Unsegmented.
- Custom channels by UTM, referrer, landing path, discount code or URL parameter (/campaign_performance, /docs/guides/custom-marketing-channels). Manual spend entry for influencer/affiliate/podcast/TV/agency fees: date range, evenly spread per day, store currency, no recurring entries or file import; feeds spend, ROAS, CAC, MER, "net profit" (/docs/guides/add-channel-spend). [D]
- Exclude orders (Shopify tags, POS, draft, subscription; WooCommerce subscription filter; Magento store view) - applies to new orders only (/docs/guides/exclude-orders). [D]

### Post-purchase survey (https://thoughtmetric.io/customer_surveys, /docs/guides/post-purchase-surveys) [D]
- "How did you hear about us?" on Thank You page; editable question/button/thank-you text; options map to built-in or custom channels/segments; per-option Translate; randomised order; single-choice, no free text; one survey per store; included in all plans.
- Answers count if submitted within 10 minutes; "Search Engine" ignored if a Google/Bing ad click exists, "Social Media" ignored if Meta/TikTok/Pinterest ad click exists.
- Reporting: Customers > Surveys (respondents, response rate, chart by channel); survey touchpoint in each order journey; survey results API. Shopify needs the survey block added in the checkout editor; WooCommerce guide exists.

### Campaign performance (https://thoughtmetric.io/campaign_performance) [V]
- Campaign / ad set / ad level ROAS, CPA, conversions, spend; split by new vs returning customers; data syncs every 10 minutes (pricing page).
- "Ad Central": switch platforms/accounts without logging in again. "Compare Lines": two metrics on one chart.
- Ad-account campaign-name filter when an account is shared across stores (/docs/integrations/campaign-filter).

### Creative performance (https://thoughtmetric.io/creative_performance) [V]
- Sort/filter creatives by ROAS, sales, CPA; flag underperformers; side-by-side comparison; video vs image toggle; copy/format insights; cross-platform in one view. No creative tagging/AI creative analysis described.

### Customer analytics (https://thoughtmetric.io/customer_analytics) [V]
- LTV overall and by channel; repeat purchase tracking; new vs returning (also by channel/campaign); avg time to order; touchpoints to order; journey paths; location breakdown (country/state/city; filters in reports). Cohort analysis and RFM NOT mentioned on the page (the glossary defines "Cohort Analysis" only as a term).

### Product analytics (https://thoughtmetric.io/product_analytics) [V]
- Which channels/campaigns sell each product; new vs returning by product; ROAS/CPC by product; repeat purchase and retention by SKU; bundles / frequently-bought-together pairs; AOV/upsell/cross-sell hints. No COGS/margin/profit report on this page; Polar comparison page also makes no profit/COGS claim.

### Custom reports (https://thoughtmetric.io/custom_reports, /docs/guides/custom-reports) [D]
- Multiple reports per store; drag/resize layout; pre-made widgets (Total Sales, Blended ROAS...).
- Widgets: Number, Key Indicator (trend line), Table (up to 8 metrics, 1 breakdown, up to 500 rows), Line (up to 5), Stacked Area, Bar/Horizontal Bar (up to 5), Pie, Gauge (thresholds), Funnel (2-5 steps), Goal (target between dates), Label.
- Filters: channel, landing page, account, campaign/adset name and label, country/state/city, SKU, product name/category, UTMs (Contains/Equals, up to 8 values). Date picker: daily/weekly/monthly, compare to previous period.
- Custom metrics via formula (+ - * / and parentheses; formats decimal/number/currency/percent); saved per widget only; cannot reference other custom metrics. Export CSV for Table widgets only. Roles: Admin/Store Admin edit, Read Only view/export. No scheduled email delivery described in docs.

### AI
- Brainiac in-app assistant (launched Dec 2, 2026): reads all data, inline charts/tables, CSV generation, changes account settings, builds/edits Custom Reports; side panel from lower-right icon. https://thoughtmetric.io/blog/new-in-thoughtmetric-brainiac-an-ai-assistant-built-into-your-account [V]
- AI Connectors (MCP) for Claude and ChatGPT (also claimed Copilot/any agent on comparison pages): natural-language queries, wasted-spend ranking, Slack scheduled reports, Google Sheets, client slide decks, dashboards in Claude. Claude needs a paid Claude plan; connect via connector directory. https://thoughtmetric.io/ai_connectors, /docs/integrations/claude. Included in every plan. Positioned as complement, "do not replace dashboards".
- Not described: forecasting/predictive, anomaly alerts, budget optimisation recommendations.

### Conversion API / data out (https://thoughtmetric.io/server_side_tagging) [V]
- Server-side conversion upload to Meta and Google Ads (docs: /docs/integrations/facebook-conversion-api, /google-ads-conversion-api; Google customer data terms required). Option to stop sending subscription purchases to Meta CAPI.
- Read API (GET, bearer token, 15 requests/min/key): performance by store/channel/campaign/product/product category; new vs returning (and by channel); customer LTV (and by channel); all orders with attribution; survey results (https://thoughtmetric.io/docs/api/read-api). Insert API for pageview/order/refund/customer/add-to-cart/view-product events; JS API `event()`, `identify()`. Exports are CSV only (/docs/guides/exporting-data).

### Admin / platform
- Multiple stores per account; unlimited users; user roles; 2FA (authenticator app); white-label (agency logo); PII anonymisation (hash names/emails before storage, via pixel); store timezone; single store currency (default USD; mixed-currency conversion not documented); notification settings; multi-currency "supported" per pricing page.
- Free tools: UTM builder (/utm-builder), glossary (~70 terms incl. COGS, gross margin, payback period), benchmarks (/benchmarks; BFCM 2026 benchmarks across 200 brands on blog).

## 3. Integrations (https://thoughtmetric.io/integrations, 36 listed)
- Store platforms (5): Shopify (incl. headless), WooCommerce, BigCommerce, Magento (2), Google Tag Manager; custom HTML site via pixel/API (/docs/get-started).
- Ad platforms (16): Meta, Google Ads, Bing Ads, Instagram, TikTok, Pinterest, ChatGPT Ads, Snapchat Ads, AppLovin, Reddit Ads, AdRoll, Criteo, LinkedIn Ads, Outbrain, Taboola, X Ads. Docs show spend/campaign sync guides only for: Facebook/Instagram, Google, Bing, TikTok, Snapchat, Criteo, AppLovin, ChatGPT Ads (/docs/integrations). Pinterest is tracking-parameter based per /docs/tracking-parameters. Others are presumably tracked via UTM; sync depth for Reddit/Taboola/X/LinkedIn unverified.
- Email/SMS/other (13): Klaviyo, Privy, ClickSend, Emotive, Attentive, Constant Contact, Mailchimp, Awin, Drip, Omnisend, Postscript, Sendlane, Yotpo. These are channel classification/touchpoint sources (UTM-based), not deep data sync. [inference]
- AI (2): ChatGPT, Claude.
- Not listed: any courier/shipping, payments/COD gateway, WhatsApp, Razorpay, Shiprocket, Google Analytics/Search Console import, Amazon/marketplaces, Shopify Flow; Shopify and WooCommerce APIs supply returns/refunds/order detail.

## 4. Pricing (https://thoughtmetric.io/pricing) [V]
Basis: monthly PAGEVIEWS (not orders). All features in every tier; unlimited users; no add-ons.

| Pageviews/mo | Monthly | Annual (per mo) |
|---|---|---|
| up to 50k | $99 | $83 |
| 100k | $199 | $166 |
| 200k | $299 | $249 |
| 300k | $399 | $333 |
| 400k | $499 | $415 |
| 500k | $599 | $499 |
| 600k | $699 | $583 |
| 700k | $799 | $665 |
| 800k | $899 | $749 |
| 1M | $999 | $833 |
| 2M | $1,250 | $1,040 |
| 3M | $1,500 | $1,250 |
| >3M | contact sales | |
- Free trial on every plan (length and card requirement not stated). Annual = "two free months". Overage: notified after two consecutive months over limit, then moved to next tier; no surprise bills. Month-to-month, cancel anytime, no annual lock-in. Competitor pages: "plans start at $99"; Northbeam Starter claimed $1,500/mo; Triple Whale claimed 12-month contract (unsourced).
- Includes: 5 attribution models, 10-minute data refresh, all integrations, onboarding call, API export, live human support, Brainiac, AI connectors, custom reports, CAPI, server-side tagging, surveys.
- Affiliate: up to 10% recurring, max 12 months, PayPal monthly (https://thoughtmetric.io/affiliate). Agency program: Silver/Gold/Platinum by MRR (<$1k: 0%; $1-5k: 10% for 12 months; $5k+: 15% for 12 months), white-label, partner directory (https://thoughtmetric.io/agencies).

## 5. NOT offered or weak (relative to an India COD D2C use case)
Absence is inferred from pages not mentioning a feature; not confirmed with the vendor.
- Profit/COGS/margin: no COGS import, product margin, contribution margin or net-profit dashboard found. Only a passing "net profit" mention in the manual-spend doc (/docs/guides/add-channel-spend); API docs do not name profit/COGS fields.
- Forecasting, cohorts/retention curves, RFM, funnel analytics beyond a Funnel widget over chosen metrics: not offered per pages read.
- COD / RTO / NDR / delivery status, courier integrations, pincode serviceability, cancellation/return-rate risk: none. Orders from WooCommerce exclude cancelled/failed/refunded; BigCommerce excludes declined/disputed/incomplete (/docs/guides/exclude-orders) - orders are counted by placement, with no shipping lifecycle.
- Call workflows, dialer, WhatsApp, WhatsApp/SMS sending: none. SMS/email tools appear only as attribution sources.
- India: pricing in USD only; store currency is one setting (default USD); no INR, GST, Indian ad-platform or payment-gateway mentions; Meta/Google only for CAPI; no Razorpay/Cashfree/Shiprocket/Delhivery etc.
- Data export: CSV from Table widgets only; no scheduled email reports in docs (Slack/Sheets via AI connector instead); API 15 req/min.
- Pricing on traffic, so high-traffic/low-AOV stores (typical for COD D2C) pay more per order; no order-volume pricing.
- Security: Google Cloud, encryption in transit and at rest, logical tenant separation, read-only integrations, 2FA, DPA on request; no SOC 2/ISO/GDPR/CCPA statement found (https://thoughtmetric.io/data-security). Multi-touch formula and accuracy are undisclosed; comparison pages list zero ThoughtMetric limitations and all "wins" are self-assessed.

## 6. UX ideas worth copying
- Price page: single transparent pageview ladder, annual toggle, "every feature included, nothing gated", explicit overage rule (no surprise bill).
- Home/product pages repeat one realistic dashboard mock with ROAS/MER/CAC/AOV and a "Touchpoints for this order" panel; order-level journey view is the hero explanatory device.
- Custom reports: a widget catalogue with hard documented limits (metrics per widget), goal/gauge/funnel widgets, formula-based custom metrics, per-role dashboards.
- Brainiac: right-side AI panel that proposes a report, asks approval, then builds and links it (approve-then-build pattern). MCP connectors for Claude/ChatGPT with Slack/Sheets scheduled reports.
- Docs as a real onboarding path: per-platform install guides, "confirm data is flowing" check, FAQ about "why fewer orders than Facebook" (reconciliation transparency).
- Survey blending rules spelled out (10-minute window, ignore vague answers when click exists); randomised option order.
- Distinct "Compare Lines" two-metric overlay and "Ad Central" account switcher.
- Competitor pages with tables and explicit pricing contrasts; free utility tools (UTM builder, glossary, benchmarks) as lead gen; agency white-label tiering.

## 7. Pages visited (all via WebFetch; 200 unless noted)
Home /, /pricing, /marketing_attribution, /campaign_performance, /creative_performance, /customer_analytics, /product_analytics, /custom_reports, /ai_connectors, /integrations, /server_side_tagging, /customer_surveys, /data-security, /case-studies (listing only; 10 individual case-study posts not opened), /thoughtmetric-vs-triplewhale, -northbeam, -polar-analytics, -wicked-reports, -hyros, -rockerbox, /agencies, /affiliate, /blog (first page; Brainiac post opened; other posts not opened), /benchmarks (body not captured), /utm-builder (body not captured), /ecommerce-glossary, /docs, /docs/faq (questions only, answers not opened), /docs/guides (index), /docs/integrations (index), /docs/api, /docs/api/read-api, /docs/tracking-parameters, /docs/integrations/claude, and guides: attribution-models, custom-reports, exclude-orders, add-channel-spend, exporting-data, store-currency, pii-anonymization, post-purchase-surveys, automatically-tracked-channels.
404: /sitemap.xml, /changelog (no public changelog; blog "Product Updates" category is the only update feed), /docs/faq/what-does-thoughtmetric-cost, /docs/faq/does-thoughtmetric-track-historical-data (guessed URLs).
Not visited: /careers, /contact, /tos.html, /privacypolicy.html, /affiliate-tos.html, /docs/get-started/*, other guides (add-a-user, multiple-stores, white-label, 2FA...), individual FAQ answers, 7+ remaining blog "alternatives" posts, G2 page, case-study post bodies. There are no "solutions" or "forecasting"/"profit"/"funnel" product pages on the site.
