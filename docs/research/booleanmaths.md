# BooleanMaths competitor research (read-only, public pages only)

Method: fetched about 45 public pages via WebFetch (Chrome tools were loaded but not needed). No login, no forms, no demo booking, no downloads. Fetch tool paraphrases pages, so wording is not verbatim. Retrieved Dec 2026 (site pages show "published Dec 9, 2026").

Marking: **[V]** = vendor-claimed (all product claims are vendor claims; nothing independently verified). **[F]** = fact observable on a third-party surface (Shopify App Store listing) or a plain description of what a page states. Where I flag "(listing)" it is from apps.shopify.com.

---

## 1. What it is

- Marketing analytics / attribution / profit platform for Shopify and D2C brands, India-first. Tagline "AI Marketing Engine"; hero: "Data you can trust, enabling accurate AI agents". https://booleanmaths.com/
- Claims: used by 100+ D2C brands [V] (home, about), "250+ D2C brands served" (https://booleanmaths.com/faq), "75+ brands" (https://booleanmaths.com/resources/booleanmaths-vs-claude). Inconsistent counts. 10M+ orders tracked; "$100M+" revenue tracked (https://booleanmaths.com/about-us) [V].
- Founders (https://booleanmaths.com/about-us): Nitesh Singh, CEO and Founder (IIT Bombay; ex Head of Data Science at CreditMate, acquired by Paytm; ex Citibank, SunEdison). Saurav Suman, Founder (IIT Jodhpur; leads product and engineering; ex Raydar, Voylla, Auronia, DSP, CreditMate). Team listed: Yatin Chaudhari, Tushar Verma, Kedar Shenoy (developers), Nishigandha Sudame (UX/UI). Not stated: HQ, founding year, funding.
- Legal entity (Shopify listing, https://apps.shopify.com/booleanmaths) [F]: Medront Datalabs Private Limted (sic), Bangalore, KA 560094. App listing name "BooleanMaths Attribution+CAPI", launched Mar 3, 2025, rating 5.0 from 10 reviews.
- Target customer: Indian D2C on Shopify/Shopify Plus, especially COD-heavy, using third-party checkouts (GoKwik, Shopflo, Razorpay, Shiprocket checkout); also agencies (multi-client workspaces, per FAQ), and Amazon/Flipkart/quick-commerce sellers. https://booleanmaths.com/faq
- Positioning: "fixes over-attribution", survey-calibrated attribution, delivered-revenue / RTO-aware P&L, AI agent (Pi) and MCP so Claude/ChatGPT/Gemini can query the same data.
- Support model: founder-led, WhatsApp and strategy calls [V] (https://booleanmaths.com/resources/triple-whale-vs-booleanmaths). Demo: 20-min TidyCal call. Product-led link: app at https://app.booleanmaths.com.

## 2. Feature inventory (grouped)

### 2.1 Core metrics and analytics
- Live P&L: CM1 (revenue minus COGS, shipping, payment, handling), CM2 (CM1 minus ad spend), CM3 (CM2 minus fixed costs spread across orders: salaries, warehouse, software). By order, SKU, campaign, ad set, ad, channel, geography, payment method, cohort. https://booleanmaths.com/products/live-p-l [V]
- Full P&L waterfall view with each layer as % of revenue, optional projections for rest of period, fixed cost spreading. Same page.
- Default costs so margins show immediately; recalc when real costs entered. Same page.
- Cost inputs: shipping/fulfilment from Shiprocket, Delhivery, ClickPost, Quickship, WareIQ; COGS from Shopify or uploaded; per-SKU packaging, handling, tax rates (per-product brackets e.g. 18% and 5%, not blended); fragile/heavy items. Claims margin within 1% of finance month-end. https://booleanmaths.com/resources/accurate-d2c-profitability [V]. No COD fee value stated; reverse shipping "accounted for", no method.
- RTO projection for in-transit orders (shipping takes 2-3 days to mature); delivered shipments used as revenue signal. Same page.
- Metrics guides (definitions, formulas, decision bands): True ROAS, Incremental ROAS, Blended ROAS/MER, New-customer ROAS, Break-even ROAS, Marginal ROAS, Platform over-attribution, Attribution models, CM1/CM2/CM3, POAS, Net realised revenue, LTV, LTV:CAC, CAC payback, New-customer CAC, Repeat purchase rate, Reach, Frequency, Creative fatigue, Hook/hold rate, plus India set: RTO rate, Delivered ROAS, Effective CPA. https://booleanmaths.com/guides and sub-pages.
  - RTO rate = RTO orders / shipped (resolved) orders; cohort by order date; separate cancellation vs RTO vs return; RTO cost = RTO orders x (forward + return shipping + damage). https://booleanmaths.com/guides/india-d2c/rto-rate
  - Delivered ROAS = delivered revenue / ad spend; recent-days estimate = delivered + in-transit x (1 - expected RTO). https://booleanmaths.com/guides/india-d2c/delivered-roas
  - Effective CPA = spend / delivered orders = placed CPA / (1 - loss rate). https://booleanmaths.com/guides/india-d2c/effective-cpa
- ROAS decomposition, discounts analysis, LTV and new-customer stats for cohorts and geo segments (Shopify listing). Cohorts: acquisition, monthly, LTV cohorts with repeat curves via MCP (https://booleanmaths.com/mcp).
- Channel Overview: Shopify, Amazon, Flipkart, quick commerce in one view (https://booleanmaths.com/amazon).
- Superset dashboards, downloads, summary emails (roadmap "completed", https://booleanmaths.com/roadmap). Built-in dashboards and CSV; no warehouse connector [V per vs-EasyInsights page].

### 2.2 Attribution
- Four built-in models (first touch, last touch, linear, any touch) with chosen lookback windows; custom models; side-by-side comparison; brand default. https://booleanmaths.com/products/multi-channel-attribution. (Other pages claim "10+ models incl. U-shape, time-decay": https://booleanmaths.com/resources/booleanmaths-vs-easyinsights and roadmap; inconsistent.)
- FAQ options: windows 1/7/30/60 days or lifetime; touchpoint filtering; identity graph Enriched vs Standard; conversion signal delivery vs purchase; attribution date order vs click. https://booleanmaths.com/faq
- Survey-calibrated attribution: per-channel correction factor from post-purchase survey, rebalanced to real order totals. Multi-attribution page.
- True ROAS beside platform ROAS; channel overlap (Meta/Google/WhatsApp/organic); order journeys (every ad, session, device, checkout step); order status (delivered/cancelled/RTO) on the same row; saved views with per-user overrides; CM1/CM2 next to attributed revenue; order-level dedup; cancelled and returned orders excluded from attributed revenue. Same page.
- Journey enrichment: server-side first-party tracking; probabilistic cross-browser stitching on same device (Instagram in-app to Chrome/Safari); deterministic cross-device via email/phone/login; cart-token recovery from GoKwik, Shopflo, Razorpay, Shiprocket checkouts. https://booleanmaths.com/products/user-journey-enrichment. Claims 99.3% third-party-checkout session merge [V] (https://booleanmaths.com/resources/booleanmaths-vs-ga4).
- App attribution: server-side SDK for native iOS/Android apps; first/last touch; deep links + deferred deep links; web+app order dedup; setup fee plus order-volume pricing. https://booleanmaths.com/app-attribution
- Multi-store tracking: any number of domains/currencies/ad accounts; separate pixels and CAPI per store; one reporting currency at order-date rate; GDPR/DPDP/APP per store; ~3 weeks setup with historical backfill. https://booleanmaths.com/products/multi-store-tracking
- MMM and budget planning: up to 18 months daily data; incremental revenue per channel; saturation curves/marginal ROAS with confidence intervals; cross-channel halo (paid social to branded search and Amazon); budget scenarios on orders/revenue/CM2; weekly demand forecast incl. festive; per-event lift and stock-by dates; workflows take 3-6 min. https://booleanmaths.com/products/mmm-budget-planning
- Post-purchase survey: Shopify thank-you page, no theme edits, multiple choice/text/rating, branching (new vs returning, product, order value), low-rating follow-up, preview, real-time by channel/product/customer type, feeds attribution and audiences. https://booleanmaths.com/products/post-purchase-survey. Claims ~20% response rate [V]. Case study: 2,853 responses, 4 personas.
- Custom and derived events; UTM links with influencer ROAS (roadmap, in progress).

### 2.3 RTO / COD
- RTO traced to channel, campaign, ad; RTO and COD costs assigned to orders in P&L. Live P&L page.
- RTO segmentation by payment method, pincode/city, behaviour, IP/device, delivery timeline; order-level RTO risk score at placement (flag for IVR confirmation, nudge prepay, cancel delayed shipments); delivery status pushed to ad platforms via CAPI. https://booleanmaths.com/resources/reducing-rtos-with-data. Claims 30% RTO reduction in 3 weeks [V]. Note: this is described as a method; it is unclear from public pages whether the risk score is a shipped product screen.
- RTO-aware CAPI: risky COD orders discounted by delivery probability before Meta sees them; net_revenue (profit) and predicted_ltv fields. https://booleanmaths.com/products/capi-for-pltv-profit
- WhatsApp journeys: COD order confirmation before dispatch, high-risk address verification, COD-to-prepaid nudge (via partners). https://booleanmaths.com/products/retention
- RTO Root Cause AI workflow: by pincode, COD share, courier, rupee impact (~90 sec). https://booleanmaths.com/ai-workflows
- Interactive Geo Map lab: RTO and AOV by state/district. https://booleanmaths.com/mcp-labs
- Audience exclusion of RTO-prone customers. https://booleanmaths.com/products/audiences
- Custom CAPI events: COD, prepaid, new, repeat, high-AOV purchases. https://booleanmaths.com/products/capi-server-side-tracking

### 2.4 Server-side tracking / CAPI
- Meta CAPI (hashed customer data, dedup by shared event ID), Google Enhanced Conversions, ChatGPT Ads CAPI; page views, add to cart, checkout, purchase, custom events; target EMQ 9+; staged rollout (days 1-3 verify, day 3 top-funnel, day 5 purchase). https://booleanmaths.com/products/capi-server-side-tracking
- Profit/pLTV CAPI: Meta eligibility thresholds described (~200 purchases/28 days for Profit; ~100 Meta-attributed/week for 4 weeks for pLTV). Capi-for-pltv page.
- Self-serve (all plans) vs managed CAPI (custom events, EMQ ownership; Business and up). Pricing page.
- Case studies: CAPI brands 23% higher Meta ROAS across 58 brands [V]; Google Ads server-side +82% visibility vs GA4 [V] (home).

### 2.5 Marketing / audiences / retention
- Audiences: one customer record; rules on frequency, order value, products (bought A not B), payment method, source, delivery outcome, near-buyers, highest LTV; NL builder via Pi; est. reach/contactable/Meta CAPI reach; holdout splits; daily or hourly refresh; consent and access control; exclusions. Destinations: Meta, Google, BiteSpeed, BIK, Klaviyo, Boolean Engage. Says it covers core CDP features. https://booleanmaths.com/products/audiences
- Boolean Engage (retention, WhatsApp, via BiteSpeed/BIK/YourLio, email via Klaviyo): journeys with triggers/waits/conditions/messages; abandoned cart, browse abandonment, no-purchase search, 30/60/90-day replenishment and winback, COD confirmation, RTO address check, review requests, cross-sell; Pi drafts audience + template match; repeat-order attribution with CM per order. https://booleanmaths.com/products/retention. Case: 16.9x vs 7.24x ROI on one brand's WhatsApp broadcasts, one 30-day window, derived comparison (https://booleanmaths.com/case-study/audiences-for-whatsapp) [V].
- Contact enrichment: identify "up to 30%" of anonymous visitors via identity graph of opted-in data; respects cookie banner; per-brand isolation; feeds abandoned-cart WhatsApp/email. https://booleanmaths.com/products/contact-enrichment [V]. (Compliance-sensitive.)
- ChatGPT Ads measurement. https://booleanmaths.com/chatgpt-ads (page exists; not read in detail).

### 2.5b Creative
- Multimodal AI reads on-screen text, transcribes voiceover; tags 20+ attributes (format, hook, emotion, persona, language, offer, angle, message, on-screen text); scores spend, true ROAS, CM1, CM2, hook rate, hold rate, funnel stage; attribute leaderboard; fatigue alerts per ad (frequency, CPM, true ROAS trend, new vs repeat reach); untested hook/angle combinations; influencer tagging; Scale / Keep / Fix / Cut verdicts vs breakeven ROAS. Meta and Google only. https://booleanmaths.com/products/creative-ai-analysis
- "BooleanVision" new launch (home) = creative layer that extracts hook/messaging and recommends combos.
- Labs: Creative Library Diagnostic, What Video Message Works, Ad Decision Planner, Scale & Kill. https://booleanmaths.com/mcp-labs

### 2.6 Ops / shipping / couriers
- Courier integrations: Shiprocket, Delhivery, ClickPost, WareIQ, KwikShip/Quickship. https://booleanmaths.com/integrations, faq. Used for: delivery status by order ID, shipping cost, RTO attribution. No evidence of NDR actions, courier performance scorecard, delivery promise/ETA, remittance/COD settlement reconciliation, or label/booking features.
- Pincode/geography performance (Amazon page lists "geography and pincode performance").

### 2.7 Inventory / catalog
- Catalog: ad spend per product/variant across catalogue ads, Shopping, PMax; ROAS and CM2 per product; stockout alerts (wasted spend on OOS variants, missed revenue by day, low stock, ads still running on each variant); one feed to Meta and Google with edit of titles/prices/labels; feed rules on each sync (mark OOS at zero inventory, low-stock labels, restore). Meta catalogue management is "early access" on Pro. https://booleanmaths.com/products/catalog
- Flipkart: orders, cancellations (rates and reasons), dispatch SLA, stock by listing. https://booleanmaths.com/commerce/flipkart
- Quick commerce (Blinkit, Zepto, Instamart): sales, inventory with days of stock cover, ads, purchase orders, per-SKU cross-platform view. https://booleanmaths.com/commerce/quick-commerce
- Amazon.in: Seller Central + Ads via official APIs; profit per ASIN net of referral/FBA/storage/returns/ads; ACoS, TACoS, marginal ROAS; return rate by reason/region; daily refresh. https://booleanmaths.com/amazon
- Festive Demand Planning lab: forecasts, which SKUs to restock. https://booleanmaths.com/mcp-labs

### 2.8 Alerts and schedules
- Alerts on orders, active carts, sessions, checkouts, conversion rate, ROAS and other marketing metrics; checked every 5 minutes; set in English via Pi, backtested against recent weeks and threshold suggested; email only (no Slack/WhatsApp stated); fire history log with value, recipients, delivery status; test alert; scheduled recurring reports. https://booleanmaths.com/products/alerts-schedules
- Roadmap lists "Alerts and anomaly detection" as Planned (https://booleanmaths.com/roadmap), which conflicts with the product page. The roadmap page is likely stale.

### 2.9 AI
- Pi: in-app agent answering on deduplicated data, shows steps, 14 one-click workflows (Scale & Kill, Product Profit Truth, etc.), builds alerts/segments/journeys, scale/hold/cut calls by funnel stage, decision log, does not change ad accounts itself (recommends only). https://booleanmaths.com/pi
- Workflows named: Weekly Marketing Strategy (~4 min), Marketing Performance Tracker (6-week view), MMM Specialist, Analyse Marginal ROAS, Audit Budget Changes, Scale & Kill, RTO Root Cause, Product Profit Truth, Channel Reality Check. https://booleanmaths.com/ai-workflows (9 of 14 named).
- MCP: 30+ pre-modelled tools (attribution, profit, cohorts/LTV, creatives, inventory, marketplaces); Claude, ChatGPT, Gemini, Cursor; PII hashed/tokenised/redacted before model; admin permission carry-over; setup via demo call; read/write not specified. https://booleanmaths.com/mcp. Pricing page lists MCP in every plan; vs-EasyInsights page says Business and above (inconsistent).
- AI recommendations engine (roadmap completed).

### 2.10 Exports / permissions / mobile
- Exports: downloads, summary emails, CSV (roadmap and vs-EasyInsights); warehouse exports and API only on Amazon Enterprise; UTM API planned.
- Permissions: brand admins control which features and data each team member sees; Pi and MCP follow them; MFA for admins (DPA). RBAC mentioned in DPA https://booleanmaths.com/dpa.
- Mobile: no mobile app or responsive claim found. "Ampify" integration turns a Shopify store into an app (a partner, not their product).

### 2.11 Security / compliance
- Hosting AWS Mumbai primary; EU/US/AU on request; TLS 1.2+; AWS KMS at rest; client-side SHA-256 of email/phone/IP; daily backups with restore tests; 72-hour breach notice; audit right once a year; no certifications (no SOC 2 / ISO 27001) mentioned. https://booleanmaths.com/dpa (page says it is a standard template).
- Subprocessors named: GA4, Meta, Google Ads, BiteSpeed, Yourlio; full list on request.
- Shopify app requests broad scopes: customer PII, IP/geolocation/browsing, edit orders/returns/customers/products, web pixels, theme/checkout, Shopify Functions. https://apps.shopify.com/booleanmaths [F]

## 3. Integrations (https://booleanmaths.com/integrations)
- Ecommerce: Shopify, Amazon, WooCommerce, Magento (also Hydrogen, Ratio OS, custom on https://booleanmaths.com/shopify).
- Ads: Google Ads, Meta, ChatGPT Ads.
- MCP clients: Claude, Gemini, OpenAI, Cursor.
- Retention/messaging: Klaviyo, Mailchimp, Omnisend, BiteSpeed, Bik, KwikChat, SuperLemon, KwikEngage, QuickReply, Yourlio.
- Logistics: Shiprocket, Delhivery, ClickPost, WareIQ (plus KwikShip/Quickship on faq/other pages).
- Checkout partners (tracking): GoKwik, Shopflo, Razorpay, Shiprocket (server-side tracking page).
- Affiliate: GoAffPro. Shopify app partner: Ampify. Data enrichment: Nitro.
- Data sources: Google Sheets, PostgreSQL, MySQL, BigQuery.
- Marketplaces/QC (paid connectors): Amazon, Flipkart, Blinkit, Zepto, Instamart, Google Search Console. Also GA4.
- Not listed: Razorpay/Cashfree settlements, Shopflo as data source beyond tracking, Delhivery NDR, Unicommerce/ERP, Tally, Gorgias, TikTok, Snapchat, Pinterest, YouTube separately.

## 4. Pricing (https://booleanmaths.com/pricing; USD only on that page) [F as shown on page]

| Plan | Price/mo | Orders/mo | Trial |
|---|---|---|---|
| Startup | $99 | up to 3,000 | 7-day |
| Pro (most popular) | $249 | up to 12,000 | 7-day |
| Business | $499 | up to 36,000 | demo |
| Enterprise | custom | 36,000+ | sales |

- Monthly/Yearly toggle "Save 20%" (no yearly figures shown).
- Startup includes: server-side tracking, in-app browser stitching, GoKwik/Shopflo recovery, MTA, post-purchase surveys, live P&L (CM1-3), ROAS/channel/geo/discount/LTV analytics, RTO and shipping analytics, self-serve CAPI, audiences, creative intelligence, Pi, MCP, onboarding.
- Pro adds survey-calibrated "Boolean Attribution", Meta catalogue management (early access). Business adds managed CAPI (EMQ), MMM, P&L tuned to 99% accuracy, app attribution, priority support with SLA, custom integrations. Enterprise adds incrementality experiments, AI assistant trained on history, multi-store/multi-brand, custom ingestion.
- Add-ons: Boolean Engage +$39/+$79/+$159 (Startup/Pro/Business); Managed CAPI +$49/+$99 (included Business+); App attribution +$129 (Startup/Pro); Connectors (Amazon, Flipkart, Blinkit, Zepto, Instamart, GSC) +$39 each. Marketplace/QC orders do not count toward plan order limit.
- Done-for-you services (Tracking as a Service, Managed Attribution, custom tracking): quoted on a 20-min call.
- Amazon-only plans (https://booleanmaths.com/amazon): Growth $50/mo (5,000 orders), Scale $250/mo (25,000), Enterprise custom; 7-day trial.
- INR on Shopify listing (https://apps.shopify.com/booleanmaths, estimates, older tiers): Startup about Rs 9,141/mo (3,000 orders), Pro about Rs 18,374 (7,500), Business about Rs 36,841 (18,000), Enterprise about Rs 73,775 (36,000); yearly 24-25% off; 7-day trial.
- Stale/conflicting tiers elsewhere: vs-EasyInsights page shows Startup Rs 5.7K or $60 (3K), Pro $140 (7.5K), Business $300 (18K), Enterprise $540 (36K); top-tools page says $99/mo and 14-day trial; FAQ says 4-week trial. Treat the pricing page as current. Pricing is order-based, not GMV-based.

## 5. Gaps (versus a D2C ops dashboard with COD confirmation, calling, settlements)

Based only on absence from public pages; a logged-in app might have more.
- Call queue / CRM / calling: none. COD confirmation is via WhatsApp journeys through third-party BiteSpeed/BIK/YourLio, and "IVR confirmation" is only mentioned as something teams could do with the RTO score. No calling workflow, no call outcomes, no do-not-call, no calling-hours.
- Abandoned-cart calling: none. Abandoned cart recovery is WhatsApp/email only (retention page; Yourlio/contact enrichment).
- Duplicate-order detection: not mentioned. Their "dedup" means attribution/event dedup, not duplicate customer orders.
- Payments / settlement reconciliation: none (no Razorpay/Cashfree/PayU or COD remittance reconciliation). Razorpay is only a checkout whose tracking is recovered.
- Delivery promise / ETA / NDR management: none. Courier data used for status and cost only.
- Imports with rollback: only connector-style ingestion (Google Sheets, SQL, BigQuery, COGS upload); no stated import history, validation, or rollback.
- Order-level RTO risk scoring is described in a blog, but no product page documents a risk-score screen or action queue. Treat as unproven.
- Alerts are email only; no Slack/WhatsApp. No mobile app. No warehouse connector (own claim). Pi does not take actions on ad accounts.
- Security: no SOC 2/ISO; broad Shopify scopes.
- Self-admitted: younger, smaller integration library, no global benchmarks, Shopify-first (https://booleanmaths.com/resources/top-d2c-attribution-tools-india).
- Content consistency: pricing, trial length, model counts, brand counts disagree across pages; roadmap page contradicts product pages (lists shipped items as planned).

## 6. UX ideas worth copying
- Metric guide pages with formula, "healthy / watch / act now" decision bands, worked INR examples, and "how we handle it". Great for in-app tooltips (https://booleanmaths.com/guides/india-d2c/delivered-roas).
- Delivered ROAS and effective CPA with in-transit estimate = delivered + in-transit x (1 - expected RTO), truing up as shipments resolve; cohort RTO by order date; mark low-sample days provisional.
- Separate cancellation / RTO / return, and cost-of-RTO = forward + reverse + damage.
- Scale / Keep / Fix / Cut verdict per creative against breakeven ROAS from margin, with minimum-spend gating.
- CM1/CM2/CM3 waterfall with % of revenue and optional projection toggle; default costs so the page is useful before setup.
- Alert backtesting: show how often a threshold would have fired over past weeks before saving; fire history with delivery status; test-alert button.
- Pi shows "steps behind any answer" and keeps a decision log for later review; one-click named workflows with run-time estimates.
- Order journey view: every touchpoint behind an order with delivered/cancelled/RTO on the same row; saved views with brand default plus per-user override.
- Segment builder: live reach/contactable estimates while editing; exclusions of RTO-prone buyers.
- Feed rules with pause/edit; stock-out ad-spend waste shown per variant with the exact ads still running.
- Staged rollout checklist (day 1-3 verify, day 3, day 5) and "automated sanity checks within 24 hours".
- Pricing by order volume, add-ons priced separately, marketplace orders not counting against limit.
- Comparison pages that concede where rivals win (builds trust).

## 7. Pages visited (all https://booleanmaths.com unless noted; read via WebFetch)
/ ; /sitemap.xml (147 URLs) ; /pricing ; /integrations ; /products ; /products/live-p-l ; /products/multi-channel-attribution ; /products/capi-server-side-tracking ; /products/creative-ai-analysis ; /products/retention ; /products/audiences ; /products/catalog ; /products/alerts-schedules ; /products/user-journey-enrichment ; /products/post-purchase-survey ; /products/mmm-budget-planning ; /products/capi-for-pltv-profit ; /products/contact-enrichment ; /products/multi-store-tracking ; /pi ; /mcp ; /ai-workflows ; /mcp-labs ; /solutions ; /shopify ; /app-attribution ; /amazon ; /commerce/flipkart ; /commerce/quick-commerce ; /about-us ; /roadmap ; /faq ; /contact ; /dpa ; /case-studies ; /case-study/ad-scaling-with-mmm ; /case-study/audiences-for-whatsapp ; /resources/triple-whale-vs-booleanmaths ; /resources/booleanmaths-vs-easyinsights ; /resources/top-d2c-attribution-tools-india ; /resources/reducing-rtos-with-data ; /resources/accurate-d2c-profitability ; /resources/booleanmaths-vs-ga4 ; /resources/booleanmaths-vs-claude ; /guides/india-d2c/rto-rate ; /guides/india-d2c/delivered-roas ; /guides/india-d2c/effective-cpa ; https://apps.shopify.com/booleanmaths.

Not read (exist in sitemap): /chatgpt-ads, /products/audiences-segmentation, /commerce/shopify-hydrogen, /commerce/ratio-os, /commerce/quick-commerce/{blinkit,zepto,instamart}, /bfcm, /impact, /resources/* other (price-elasticity, roas-decomposition, marginal-roas-saturation-curves, how-to-measure-crosschannel-halo, session-enrichment, meta-pixel-vs-server-side-capi, etc.), /resources/booleanmaths-vs-gomarble, remaining ~11 case studies, 18 blog posts (/blogs/*, mostly 2025 attribution education), /guides/* other metric pages, /terms-of-use, /privacy-policy, /refund-policy. No dedicated help centre or changelog exists beyond /faq, /guides, /roadmap (stale). No dedicated security page beyond /dpa.
