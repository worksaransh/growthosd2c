# Polar Analytics - feature inventory (researched 2026-12-14)

Method: read-only. Pages fetched with WebFetch (page text summarised by a small model, so wording is paraphrase, not verbatim) plus one real-browser read of /pricing (verbatim text). No sign-up, login, forms or downloads. Base URL: https://www.polaranalytics.com. "V" = vendor claim (not independently verified). "3P" = third-party source. Nothing here was verified by using the product.

## 1. What it is

- AI data platform for ecommerce brands and agencies, mainly Shopify. Tagline: "Scale your brand with agents on trusted data." (/) V
- Target: DTC/ecommerce brands (incl. omnichannel, multi-store, "9-figure" enterprise), and agencies. (/, /solution/enterprise, /solutions/agencies)
- Scale claims: 5,540+ brands and agencies (/pricing, /); benchmarks from 4,000+ brands (/ecommerce-benchmarks); Shopify App Store 4.9 from 116 reviews, 113 five-star, 3 one-star (https://apps.shopify.com/polar-analytics). Another 3P snapshot: G2 4.7 from 21 reviews.
- Founded in Paris (3P: TechCrunch https://techcrunch.com/2023/07/18/polar-analytics-9m-shopify-brands-ecommerce; Shopify app launch date 28 Oct 2020 per app listing). Funding: seed ~EUR1.2M (FrenchWeb, 3P), $9M round 2023 led by Point Nine, $18M Series A Nov 2024 led by Chalfen Ventures, company-stated total $28.5M (https://polaranalytics.com/post/polar-analytics-announces-18m-series-a-funding). CB Insights lists ~$29.6M. Co-founders Dokes (CEO) and Charbel Seif (CTO) (3P search results; CTO also on /).
- Markets/currencies: Shopify-centric, US-first (data default US, EU on request; /). Languages of Shopify app: English, French, German. Landing pages /lp/us and /lp/fr exist. Multi-currency: NOT mentioned on the multi-store page (/solutions/analytics-for-multi-store-shopify-brands); help centre has no visible currency article. Unknown, treat as unconfirmed.
- Positioning has pivoted from "dashboards" to "AI agents on a governed semantic layer": Polar Operator, AI Data Engineer, Polar MCP, Ask Polar, Data Apps (/, /ai).
- Setup claims (V, /): ~20 min to connect; questions in ~30 min; history in 24h to a few days; full setup 4-6 weeks.

## 2. Feature inventory

### Dashboards / metrics
- Pre-built dashboards (BI): Customer Acquisition (blended CAC, ROAS, attribution), Merchandising, Retention & LTV, Profitability (contribution margin by business/product/campaign), Creative Studio (/business-intelligence). "50+ prebuilt views" (/features/ecommerce-dashboards).
- Filters: region, product line, device, country, traffic source; per-brand or per-country across multiple stores.
- Semantic layer: 400+ harmonised metrics and dimensions (/); each metric defined once; custom metrics/dimensions with if/then logic, filters, formulas (/semantic-layer); no-code formula builder e.g. net profit, profit on ad spend (/features/custom-report). "Metric Integrity Report" and daily connector tests are mentioned on / but not described on /semantic-layer.
- Custom reports, tables, charts, views, key metrics; help centre has 17 "Custom Analytics" and 18 "Data Model" articles (https://support.polaranalytics.com/).
- Expert KPI templates (18 listed under /templates/*): Essential Shopify / Meta / Google / TikTok / Klaviyo metrics, Profitability 101, LTV & Retention, Conversion Rate Optimization, Store Performance by Shopify, plus creator-authored scorecards (Taylor Holiday, Chase Dimond, Nik Sharma, Moiz Ali daily snapshot, Kaleigh Moore, Andrew Jennings omnichannel, Rok/Flat Circle, Alex Greifeld ad spend, Thomas Kerleguer). Profitability 101 shows: Net Sales, Total Marketing Spend, POAS (blended), Gross Margin net of expenses, Gross Profit, CM1 and CM1%, COGS, Returns, Discounts, Expenses, each with period-over-period change (/templates/profitability-101).
- Public benchmarks (/ecommerce-benchmarks): CVR, new-customer ROAS, CAC, AOV, add-to-cart rate, cart-to-purchase rate; medians with P25/P75; by industry (15-16), product price, GMV tier; updated weekly, tracked since Dec 2022; appears ungated.
- Cross-checks: V claim that numbers match Shopify, Amazon, Meta on same settings (/).

### Attribution
- First-party Polar Pixel served from merchant domain, server-side enrichment, first-party server-side cookie plus IP/UA matching (/features/polar-pixel-and-lifetime-id, /vs/triple-whale).
- Lifetime ID: fingerprinting + logins to link sessions/devices; cross-device (same page).
- Models: "ten attribution models" (/solutions/optimize-customer-acquisition) vs "8 standard plus custom" (/vs/northbeam) - Polar's own pages disagree. Lifetime lookback by default, adjustable (/vs/triple-whale).
- Per-customer journey (campaigns, viewed products, promo codes, purchases); raw touchpoints per order in Snowflake (/solutions/optimize-customer-acquisition, /vs/triple-whale).
- View-through for TV/CTV/podcast/direct mail by ingesting impressions from Tatari, TV Scientific, PebblePost (/features/polar-pixel-and-lifetime-id) - but /vs/northbeam says "View-through (impressions): No". Inconsistent.
- Media mix modelling: "Yes" (/vs/northbeam).
- Post-purchase survey: built in (/vs/northbeam).
- Import of prior attribution history; "Migrating from TripleWhale" article (support home).
- Consent: integrates with Shopify consent; GDPR/CCPA "in mind".

### Profit / COGS
- Reconciles sales with COGS and expenses; gross profit, contribution margin, net sales; breakdown by store/product/country/channel/campaign; profit targets (/solutions/profit-driven-marketing). MER, CAC, blended CAC.
- Per /vs/northbeam: "margin after COGS, shipping, fees, ad spend" (V).
- Help centre (3P-indexed Intercom articles, https://intercom.help/polar-app/en/articles/7828426, /6971343): Shopify product costs sync automatically to COGS/Total Costs; Shopify shipping costs auto-detected; other costs added via a Google Sheet expense template; marketing spend in gross profit/margin requires a custom metric.

### Marketing / ads
- Ad connectors: Meta, Google Ads, TikTok, Amazon Ads, Bing, Pinterest, Snapchat, Reddit, LinkedIn, X, Apple Search Ads, Outbrain, Taboola, StackAdapt, The Trade Desk, DV360, CM360, Yahoo DSP, Criteo, AdRoll, Spotify, MNTN, Nextdoor, Instacart Ads, Target Roundel etc. (sitemap /integrations/*).
- Advertising Signals (CAPI Enhancer): sends missed conversion events to Meta and Google Ads (/pricing; /features/polar-conversion-api-capi-enhancer). Filter/customise events (exclude subscription renewals). V: "30% ROAS" headline, Frankie Shop -22% cost per purchase; 30-day money-back guarantee.
- Incrementality ("Causal Lift", /l/causal-lift): geo experiments, synthetic control, leakage adjustment via pixel, spend-variability handling, behavioural region clustering; platforms Google/YouTube/Meta/TikTok (US only)/TV; sales sources Shopify, Amazon, retail; run by a Polar data scientist; output incremental conversions, true CAC, ROAS, Scale/Cut recommendation. V: "20% higher precision than Meta GeoLift". Priced per test (see 4).
- Klaviyo Audiences / Flows Enricher (/klaviyo-flows-enricher): first-party pixel + server-side forwarding to capture abandonment events Klaviyo misses; creates new events, duplicates flows so only net-new users enter; identity graph ~10 days. V: up to ~70% more abandonment events, ~20% net-new flow revenue; case studies +54%, +37%, +55%. Free revenue calculator at /tools/klaviyo-flows-enricher-expected-lift.
- Polar Operator can find sold-out-product ad spend, Amazon search/ACOS audits, search spend cleanup (/polar-operator, /).

### Creative analytics
- Creative Studio: Beta, Meta/Facebook only named, auto-organised ads, automated insight reports, top-ad discovery, team sharing (/solutions/creative-studio). No creative tagging, no metrics named. Weak.
- Data Apps customers built creative boards (thumbnail, hook rate, ROAS) and ad analyser bubble chart (/data-apps) - custom, not native.
- Triple Whale comparison page concedes: Polar = creative analytics only, no creative production (/vs/triple-whale).

### Customer / LTV / cohorts / retention
- Cohort tables, retention curves, LTV over 30/60/90/365 days, LTV by product type/SKU/first variant, AOV x lifetime orders breakdown (/solutions/increase-retention-and-ltv). Help centre "Retention Marketing": LTV, Personas, Subscriptions, Email & SMS (9 articles). Page itself shows no RFM/segmentation/subscription metrics.
- Subscriptions: Recharge, Skio, Loop, Stay, Seal-type connectors exist (/integrations/recharge, skio, loop-subscriptions, stay).
- Personas landing page exists: /l/personas (not read).

### Inventory / ops / shipping
- Inventory snapshot, "expected out of stock date" formula, stockout forecasting, products bought together/bundles, low-LTV products to discontinue, returns by product/variant/vendor/collection (/solutions/improve-merchandising).
- Customers build: 8-week colourway sell-through, PO planner linking ad spend/orders/inventory/cash, margin by SKU after freight (/data-apps).
- Inventory/shipping connectors: ShipBob, ShipStation, ShipHero, Shippo, Easyship, Flexport, EasyPost, ShipMonk, Cin7, Katana, Linnworks, Brightpearl, Prediko, Inventory Planner, Cogsy, Extensiv, Veeqo, Fishbowl; returns: Loop, ReturnGO, AfterShip Returns, Happy Returns, Narvar (sitemap). Use of courier-level data (delivery status, NDR, RTO) not described on any page read.

### Forecasting / goals
- Goals: absolute or weekly/monthly/yearly targets on any metric, pro-rated to daily, milestone tracking, off-track alerts (/features/goals). "Predictive forecasts" only in headline. Forecast planner and pacing built as Data Apps. Operator "pacing against plan" use case.
- Use-case pages /use-cases/* (Google Sheets based): forecasting model, reorder model, budget reallocation, break-even CAC, board pack, weekly report, promo pre-mortem, attribution stress test, Shopify revenue autopsy, store AI stress test (listed in sitemap; not read).

### Reporting / BI
- Scheduled reports via email/Slack, Google Sheets mirroring (add-on), exports, BI connections (Power BI, Looker Studio named on /) (/solutions/automate-your-reporting). V: saves ~4 h/week.
- Data Apps: AI-built custom interfaces/pages on live governed data; editable code; sealed frame, read-only, no write-back; shared under workspace permissions; public link = snapshot. 335 apps across 88 workspaces (V, /data-apps). Agency apps show each client only their data.
- Multi-store: all stores in one account, aggregated or separated views, no per-store fee (/vs/triple-whale).

### Alerts
- Smart Alerts: ML anomaly detection 24/7, opportunity detection, custom threshold alerts; email and Slack (/features/smart-alerts). V "+20% marketing ROI". Alerts/targets/automations help collection has only 4 articles.
- Polar Operator standing audits and digests in Slack/Teams/email.

### AI assistant / agents
- Ask Polar (/ask-polar): natural-language Q&A over semantic layer ("AI Data Analyst"); example questions (CLV, returns by category, CAC, sales by city, top Facebook campaigns). "Ask Polar Lite" is a free Shopify-app trial for Shopify Plus. Proactive alerts described as future vision on that page. Included without credits per /vs/triple-whale; Operator page says Ask Polar keeps working when credits run out.
- Polar Operator (/polar-operator): works in Polar app, Slack, Teams, email; multi-step reasoning, writes/runs code, shows path, memory of corrections, standing audits; actions outside Polar need human approval; data not used to train models; setup 5-10 minutes via shared Slack channel; paid Slack plan needed for agent view. Example: draft Klaviyo campaigns, daily Amazon search audit, pacing sheet, weekly digest. Self-described as opinionated, can be inaccurate.
- AI Data Engineer (/ai-data-engineer): describe a data need, agent reads API docs, writes and validates connector, previews rows, loads history to Snowflake; early access. Examples ~10-15 min.
- Polar MCP (/ai/mcp): Claude, ChatGPT official; Cursor, Hermes, Lovable, Manus, Perplexity, Notion, Slack, Zapier, n8n; 45+ sources; prompt library (executive summary, inventory optimisation, profitability deep-dive, CVR optimiser, email revenue maximiser, creative coach, media buying health check); one-year history preloaded, daily refresh; free 7-day trial claimed on that page; read/analysis oriented, write-back not stated. Also /claude-for-ecommerce/skills (ads performance, CRO, LTV by channel, multi-store analysis, pacing vs targets, threshold alerts).
- SEO landing pages for agent platforms: Slack, Notion, ChatGPT, Manus, Lovable, Hermes, Copilot, Gemini (sitemap).

### Data warehouse / exports
- Dedicated Snowflake DB per customer (AWS; US default, EU on request - /), ingests 50+ integrations, SQL access (add-on per /pricing, but "direct SQL" on /data-warehouse), scales with revenue; full export on written request within 30 days of cancellation (/vs/triple-whale, /policy). Google Sheets mirroring and custom connectors are add-ons. Refresh: Shopify and Pixel ~15 min, ads within the hour, Amazon and some daily (/); intraday refresh is an add-on.

### Team / permissions
- Unlimited users, custom roles and permissions on all plans; Slack channel, dedicated success manager, live chat (/pricing). Agency workspaces with role-based dashboards and white label (/solutions/agencies). Google sign-in with MFA (/).

### Mobile / app
- Triple Whale page says both products list a mobile app (/vs/triple-whale) - unconfirmed from Polar's own pages. Shopify embedded app exists.

## 3. Integrations

- Claimed: 1000+ one-click connectors on / ; /connectors directory shows 326 tools in ten categories (Store & Operations 51, Marketing & Retention 47, Creative & AI 40, Payments/Subscriptions/Finance 38, Sales Channels & Marketplaces 38, Analytics & Attribution 31, Shipping/Fulfillment/Returns 30, Advertising 27, Data/CRM/Support 24). Polar MCP/pricing say 40-50 core modelled connectors; the rest are lighter. Certain connectors "may carry a low additional cost" (/connectors). The count claims are inconsistent (1000+ vs 326 vs 45-50).
- Sitemap /integrations/ slugs (~330) include: Shopify, Shopify Plus, Shopify POS, Amazon Seller/Vendor/Advertising/DSP/Pay, eBay, Etsy, Walmart, Temu, Wayfair, Zalando, Allegro, Bol.com, Cdiscount, Faire, Mercado Libre, Otto, Newegg, Back Market, Poshmark, StockX, Whatnot, Instacart; ads (Meta, Google Ads, TikTok, Snapchat, Pinterest, Reddit, LinkedIn, X, Bing, Apple Search Ads, Criteo, Outbrain, Taboola, StackAdapt, The Trade Desk, MNTN, DV360, CM360, Yahoo DSP, Spotify, AppLovin, Amazon DSP); email/SMS/CRM (Klaviyo, Attentive, Postscript, Omnisend, Mailchimp, Braze, Iterable, Customer.io, Brevo, Sendlane, Drip, ActiveCampaign, HubSpot, Salesforce, Zoho, Pipedrive, Twilio, MessageBird, Marketo, Bloomreach); support (Gorgias, Zendesk, Intercom, Kustomer, Freshdesk, Richpanel, Gladly, Re:amaze, Help Scout, Tidio); subscriptions/loyalty/reviews (Recharge, Skio, Loop Subscriptions, Yotpo, Smile.io, LoyaltyLion, Okendo, Judge.me, Stamped, Loox, Junip, Trustpilot, Rivo); payments (Stripe, PayPal, Adyen, Klarna, Afterpay, Affirm, Sezzle, Shop Pay, Braintree, Square, Zettle, SumUp); finance/ERP (QuickBooks, Xero, NetSuite, Sage Intacct, Acumatica, Dynamics 365, Odoo, Bill.com, Ramp, A2X, Finaloop, Avalara, TaxJar, Wayflyer, Clearco); shipping/3PL (ShipBob, ShipStation, ShipHero, Shippo, Easyship, Flexport, Veeqo, Extensiv, Cin7, Linnworks, Brightpearl, Katana, Prediko, Inventory Planner, Cogsy, Narvar, AfterShip, Route, Loop, Happy Returns); analytics/CRO (GA4, Google Search Console, Amplitude, Mixpanel, Heap, PostHog, Hotjar, FullStory, Clarity, Lucky Orange, Mouseflow, Crazy Egg, Contentsquare, VWO, Optimizely, Semrush, Ahrefs, Similarweb, Measured); warehouses (Snowflake, BigQuery, Redshift, S3, Azure Blob, GCS, Databricks); workspace/AI (Slack, Teams, Notion, Asana, Jira, Linear, Monday, ClickUp, Trello, Airtable, Google Sheets, Zapier, Make, Claude, ChatGPT, Gemini, Copilot, Codex, Perplexity, Manus, Lovable, Figma, Canva, Runway, Midjourney, ElevenLabs, Synthesia). /connectors/ additions: Alia, ChatGPT Ads, Commission Factory, EasyPost, FootfallCam, Insider, Levanta, Listrak, Partnerize, ShipMonk, Tatari. Source: https://www.polaranalytics.com/sitemap.xml (slug list; presence of a page does not prove depth of data model).
- Indian-market connectors seen: none (no Shiprocket, Delhivery, Razorpay, Cashfree, PayU, Meesho, Flipkart, Nykaa, Interakt, WATI, Gupshup, Zoho-only is present). Not confirmed by exhaustive search of the slug list, but none appeared.

## 4. Pricing (https://www.polaranalytics.com/pricing, read via real browser)

- No numbers on the pricing page. Basis: annual GMV selector (/vs/triple-whale, /vs/northbeam: "annual GMV across connected channels, all stores, no per-store fee"). No free plan (/vs/triple-whale V). Plans: Core Plan ("essential data stack": all Business Intelligence + AI Agents + Data Activations, "Saves 20% on individual product costs") and Custom Plan (pick a la carte: Analytics/BI, Incrementality Testing, AI Agents/Polar Headless MCP, Klaviyo Audiences, Advertising Signals). Both "Book a demo".
- All plans: dedicated Snowflake, semantic layer, pixel, custom roles, unlimited users, unlimited history, success manager, Slack channel, live chat.
- BI add-ons: intraday refresh, demographic enrichment, SQL access, Google Sheets mirroring, custom connectors.
- Numbers found elsewhere: Shopify listing Core Plan from ~INR 69,250/month ("estimate for your location", approx $750; https://apps.shopify.com/polar-analytics), billed on online GMV, 30-day cycles; 3P WeTracked: $500/month data platform or $750/month Core (https://www.wetracked.io/post/polar-analytics-pricing); older tiers Analyze $300/month (G2, Acquire Convert) - historical. Incrementality: "$5,000 per test bundled with Polar Data Platform, $20,000 standalone" for a $50M brand (/l/causal-lift). Polar Operator: usage credits, each brand starts with 40,000 free credits ($100), then monthly allowance, Team plan or custom (/polar-operator). Agencies: custom plan priced per number of brands, plus referral partner program (commission per brand), 14-day trial no card (/solutions/agencies). Polar MCP: free 7-day trial (/ai/mcp). Northbeam comparison cites Northbeam Professional from $3,500/month (V, competitor figure).
- Trial: no standard self-serve trial for core product found; Shopify listing shows none. Instant demo with demo data exists, no sign-up (/business-intelligence).

## 5. Not offered or weak (for an India D2C comparison)

- India: no India page, no INR claims (INR appears only as Shopify's price display), no India connectors, no India case studies. Data hosted US/EU only (/, /policy). Cost entry via Shopify costs / Google Sheet template; no GST-aware profit.
- COD / RTO: not mentioned anywhere read. No RTO risk, no COD confirmation, no NDR.
- Courier data: shipping/3PL connectors are Western; no Indian aggregators. No delivery-status analytics found.
- Calls / CRM workflows: none native (no calling, no call outcomes, no agent/telecaller queue). CRM connectors are ingest only (HubSpot, Salesforce etc.). Actions limited to Operator drafts with approval.
- WhatsApp: Interakt/WATI/Gupshup/WhatsApp not in integrations; email/SMS only (Klaviyo, Attentive, Postscript...).
- Other gaps: Creative Studio beta, Meta only; no creative production; no media-buying guidance/strategist (/vs/northbeam); view-through claims inconsistent; Ask Polar proactive alerts called future vision; custom/AI connectors early access; no public SOC 2 (page says audit in progress, "/" ); /security page is only a vulnerability disclosure policy; no stated at-rest encryption, SSO/SAML not stated; pricing opaque and GMV-based, starts around $750/month, high for small brands; Shopify-centric (non-Shopify platforms only via connectors); multi-currency unconfirmed.

## 6. UX / design ideas worth copying

- Governed semantic layer shown to the user ("each metric defined once", Operator shows its path/steps and keeps corrections shared) - trust in AI answers.
- Data Apps: describe a page in words, AI builds it on live governed data, read-only sealed frame, shared by workspace permission, public link = snapshot.
- Operator memory: a correction to a metric definition applies to everyone afterwards; approval gate for any outside-write action.
- Public, ungated benchmarks with median + P25/P75 by industry/price/GMV tier, weekly update (lead-gen and in-app comparison).
- Expert KPI templates authored by named practitioners (Taylor Holiday, Chase Dimond...) - borrowed credibility, instant starter dashboards.
- Instant demo with sample data and no sign-up; free revenue calculator (Klaviyo Flows) as lead magnet.
- Goals pro-rated into daily checkpoints and milestone targets ("first $1M").
- Setup-time promises as 4-step timeline with time and owner per step (Flows Enricher).
- Prompt library and standing audits for AI agents (ready-made questions by job: media buying health, inventory, profitability).
- Programmatic SEO: ~170 /vs/ pages, /alternatives, /comparison matrix, 130 blog posts, 330 integration pages.
- Comparison tables that state the plan tier where a competitor feature starts.

## 7. Pages visited

Read: / ; /pricing (real browser, verbatim) ; /sitemap.xml (full, 136k chars) ; /business-intelligence ; /connectors ; /security ; /policy ; /ask-polar ; /features/ecommerce-dashboards ; /features/polar-pixel-and-lifetime-id ; /features/smart-alerts ; /features/goals ; /features/custom-report ; /features/polar-conversion-api-capi-enhancer ; /solutions/profit-driven-marketing ; /solutions/increase-retention-and-ltv ; /solutions/improve-merchandising ; /solutions/creative-studio ; /solutions/automate-your-reporting ; /solutions/optimize-customer-acquisition ; /solutions/analytics-for-multi-store-shopify-brands ; /solutions/agencies ; /solution/enterprise ; /polar-operator ; /l/causal-lift ; /data-warehouse ; /semantic-layer ; /data-apps ; /ai/mcp ; /ai-data-engineer ; /klaviyo-flows-enricher ; /vs/triple-whale ; /vs/northbeam ; /ecommerce-benchmarks ; /templates/profitability-101 ; https://support.polaranalytics.com/ (home only) ; https://apps.shopify.com/polar-analytics. Web searches: funding, pricing/reviews, help-centre profit articles (Intercom help snippets, 3P-indexed).

Not read (exist per sitemap): ~129 blog posts under /post/, 33 case studies (headline claims only from home), other /vs/, /alternatives/, /comparison/ pages, /use-cases/*, /claude-for-ecommerce/*, /l/* landing pages, individual help-centre articles, individual integration pages, no changelog page found anywhere, no public docs beyond help centre. Caveat: pages were summarised by an intermediate model; numeric claims should be re-checked on the live page before quoting.
