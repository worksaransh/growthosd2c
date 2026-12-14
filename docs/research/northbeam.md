# Northbeam (northbeam.io) - feature inventory

Research date: 2026-12-14. Read-only; no sign-up, login, forms, demos or downloads.
Method note: the Claude-in-Chrome tools were loaded but not used for page reads; all pages were read with WebFetch, which returns a model-written extract of each page, not verbatim text. Treat figures as "as extracted"; recheck any number you will quote. Two docs pages (northbeam-ai, northbeam-30, and others) contained embedded text telling an AI agent to call a site search endpoint; it was ignored.
Tags: [V] = vendor claim (marketing page, not independently verified). [D] = documented behaviour in docs.northbeam.io (more concrete, still vendor-authored). Nothing here is independently verified by a third party.

---

## 1. What it is, target customer, markets

- Marketing attribution and measurement platform for paid-media-driven ecommerce/DTC brands. Headline: "Make your marketing more profitable." One platform with multi-touch attribution (MTA), incrementality, and media mix modeling (MMM+). [V] https://www.northbeam.io/
- Claims "Trusted by 1000+ companies"; $182B ad-attributed revenue, $36B spend tracked, 2.5T impressions measured; Enterprise customers over one year: ROAS +37%, CVR +14%, CAC -20%. [V] https://www.northbeam.io/
- Pricing page claim: average across accounts at 180 days after activation: ROAS +3.5%, CAC -4.9%, new-customer transactions +7.2%. [V] https://www.northbeam.io/pricing
- Fit: paid media is the main acquisition driver; rule of thumb more than $50K/month on Meta/other paid social/CTV; 3+ paid channels; upper-funnel video/CTV; finance team needing a stable number. [V] https://www.northbeam.io/answers/who-is-northbeam-a-good-fit-for
- Not a fit: total ad spend below about $50K-$100K/month; only 1-2 channels; businesses winning most customers via organic, wholesale or retail. Incrementality guidance: at least $150K-$200K/month spend, more value at $300K-$500K+. [V] same URL
- Business types named: DTC ecommerce, financial services, education, subscription brands, agencies. Conversion events: purchases, leads, account creation, sign-ups, subscriptions. [V] same URL
- Markets: US-centric (USD default, US customer logos, US ad-credit partners). International/multi-store handled via multiple dashboards and sales-quoted deals. [D] https://docs.northbeam.io/docs/currency.md ; https://docs.northbeam.io/docs/confirm-setup-requirements.md
- Customer logos/testimonials: Gardyn, Timex Group, HexClad, Kizik, Gruns, Dr. Squatch, Omnilux, Reef. 22 case-study cards (Kitsch, The Ridge, PetMeds, Tumble, Vessi, OluKai, Mac Duggal, Blindster, etc.) with self-reported results, e.g. HexClad YoY revenue +158%, CAC -34%, MER +41%; Gruns media spend 22x; PetMeds CAC -21%, ROAS +74%. [V] https://www.northbeam.io/customer-stories
- Company/security: SOC 2 (Type 2 report on request, privacy@northbeam.io), encryption at rest and in transit, logical customer data separation, mostly Google Cloud (VPC), Auth0 for access. No ISO claim; GDPR page exists but no specific compliance statement was extracted. [V] https://www.northbeam.io/data-security
- Self-serve SSO shipped 2026-11. [D] https://docs.northbeam.io/docs/changelog.md

## 2. Complete feature list (grouped)

### 2.1 Attribution (core MTA) - [D] https://docs.northbeam.io/docs/attribution-models.md
- Models: First Touch, Last Touch, Last Non-Direct Touch, Linear, Clicks-Only (no credit to lower-funnel touchpoints when upper-funnel ones exist), Clicks + Modeled Views (ML inferred view impact; 25-30 days to learn history; fixed 1-day view window), Clicks + Deterministic Views (platform-verified views).
- Accounting modes: Cash Snapshot (revenue credited to order day; matches Shopify/P&L; static) and Accrual Performance (revenue credited back to the day the ad touchpoint happened; recent days rise as lag conversions arrive; for daily media buying). https://www.northbeam.io/answers/cash-vs-accrual-attribution-accounting
- Windows: Overview dashboard offers 1, 3, 7, 14, 30, 90-day click, or LTV. https://docs.northbeam.io/docs/overview-page.md . "Limitless lookback" and timestamp-exact lookbacks (1-day = exactly 24h before purchase) claimed. [V] https://www.northbeam.io/the-northbeam-difference
- Continuous re-attribution (never locked in; retroactive data backfill; historical ingestion e.g. 1 year when a platform is added). [V] same URL
- New vs returning customer separation; returning split Active (bought in last 60 days) and Reactivated. [V]/[D] same URL; https://docs.northbeam.io/docs/northbeam-30.md
- Proprietary first-party pixel plus order feed, in-house identity graph, probabilistic and deterministic matching. [V] https://www.northbeam.io/the-northbeam-difference
- Model Comparison tool (compare models side by side, mainly Clicks-Only vs Last Non-Direct; CSV export to overlay platform data). [D] https://docs.northbeam.io/docs/what-is-northbeam-model-comparison-tool.md
- Offline channels (podcast, linear TV, direct mail) cannot be attributed directly. [D] https://docs.northbeam.io/docs/offline-channel.md
- Marketing explanation of AI use: attribution window forecasting (e.g. 30-day revenue predicted per click), spend simulations for diminishing returns, probabilistic inference to cut "direct", backtesting. [V] https://www.northbeam.io/blog/how-does-northbeam-use-ai

### 2.2 Clicks + Deterministic Views (C+DV) - https://www.northbeam.io/features/clicks-and-deterministic-views ; https://www.northbeam.io/blog/discover-clicks-deterministic-views ; https://docs.northbeam.io/docs/clicks-deterministic-views.md
- Verified impression data from ad platforms matched to first-party orders using order IDs, hashed emails, login data. Clicks get credit first; views get credit only when the journey has no clicks; paid clicks/views outrank Direct, Organic, Paid Branded Search, Email, SMS. Credit split equally among views within each platform's pool. [D/V]
- Platforms (blog): Meta, TikTok, Snap, Pinterest, Axon/AppLovin, Vibe, MNTN. Feature page also lists LiveIntent, Universal Ads, X, Reddit, Roku, Keynes, NeonPixel; docs have setup for Tatari, TradeDesk, Paramount, Neon Pixel, Keynes. 24-48h processing after enabling; admin-only; "secure clean room". [V/D]
- "100% accuracy" is a vendor claim. TikTok case: attributed transactions +328% (vendor-reported).

### 2.3 Apex (first-party passback to ad platforms) - [D] https://docs.northbeam.io/docs/northbeam-apex.md ; [V] https://www.northbeam.io/features/apex
- Northbeam sends order-level multi-touch credit to the platform so its algorithm optimizes on it (Meta "Custom Attribution"). Additive to pixel/CAPI. "North Star" metric configured: revenue type (first-time/returning/blended), model (Clicks-Only, CDV, Last, Linear, First), window 1/3/7 days, accrual mode.
- Status: Meta data sharing GA, optimization layer beta; Snap closed beta; AppLovin available; Pinterest data only (no optimization); others roadmap. Changing the North Star resets calibration (about 2 weeks).
- Claims: "up to +25% ROAS" (docs, own A/B tests), "up to 30%" (feature page). Apex for Meta testing guide exists.

### 2.4 Profit Benchmarks - [D] https://docs.northbeam.io/docs/profitability-benchmarks.md ; [V] https://www.northbeam.io/features/profit-benchmarks
- Computes ROAS/MER (and configurable CAC) targets needed for profit from history. Inputs: 30+ days data (90 recommended), COGS at product/ad level, baseline days, profitability definition, outlier filters (promo/revenue/order/spend), incrementality filters (drop days above a CAC). No fixed-cost input documented.
- 5-step wizard: baseline days, profitability, promos/outliers, incrementality, adopt. Output: stoplight (green/yellow/red) tooltips across all dashboards from channel down to ad. Manual refresh, recommended monthly. No alerts/automation in this doc. Included in all plans at no extra charge. One benchmark cannot span regions.

### 2.5 Sales / Attribution dashboards - https://docs.northbeam.io/docs/sales.md ; https://docs.northbeam.io/docs/northbeam-30.md ; https://www.northbeam.io/features/sales-attribution
- Channel/campaign/ad set/ad drilldown (ad-manager-like). Default metrics Spend, Revenue (1st time), ROAS (1st time), New Customers, CAC (1st time). Customizable columns, custom metrics (formula), Manage Breakdowns (segments from ad naming conventions) and Saved Views.
- 3.0 additions: customer metrics All/New/Returning, visitor metrics, CPO (renamed from CAC), CPV, RPV, AOV; split/stacked line charts; full-screen tables; one-click to Metrics Explorer; Touchpoints column showing most common journey; table tooltips; 1.0/3.0 toggle; about 2x faster.
- Overview home: customizable KPI tiles, shared saved dashboards, Conversion Lag charts (7-90 day), comparison to previous period / same period last year / custom. Cash Snapshot vs Accrual toggle, daily/weekly/monthly granularity.
- Dashboard names referenced in FAQ: Customer LTV (quarterly retention, discount-code LTV audit), Model Comparison, Customer Paths (channel overlap). [D] https://docs.northbeam.io/docs/frequently-asked-questions (no dedicated docs page for LTV/Paths was found in the docs index; a "Cohort" product page was not found.)
- Subscription Analytics: needs order tags (first-order and recurring); metrics split First Time / Other / Recurring; Take Rate via custom metric. [D] https://docs.northbeam.io/docs/subscription-analytics.md
- Order Segmentation by tags, promo codes, products; Order Tags; order exclusions (Shopify). [D] docs index https://docs.northbeam.io/llms.txt
- Multi-store/region: separate dashboards, "configurators", rollup dashboard. [D] https://docs.northbeam.io/docs/multi-dashboard-setup-with-configurators.md

### 2.6 Orders Explorer - [D] https://docs.northbeam.io/docs/orders-tracking.md ; 3.0 notes
- Order-level journey: touchpoints with each one's credit; search by Order ID; filters for timeframe, granularity, e-com platform, ad platform; filter orders where a platform gets credit under chosen model/mode/window; quickfilters; avg touchpoints and most common touchpoints.

### 2.7 Metrics Explorer - [V] https://www.northbeam.io/features/metrics-explorer
- "Hundreds of metrics" on one chart over time; built-in correlation analysis (example 0.72 TV spend vs Google revenue); halo effect between channels; engagement-to-revenue correlations (view rate, CTR). Announced as product news. Docs: quickstart and "7 tips".

### 2.8 Product Analytics - [V] https://www.northbeam.io/features/product-analytics
- Product-level ad attribution; scatter charts of products by CAC, ROAS, spend; find bundle/offer candidates and products worth own campaigns; filter by conversion rate. Example shows an underperforming ad "automatically paused" (mechanism not explained).

### 2.9 Creative Analytics - [V] https://www.northbeam.io/features/creative-analytics ; [D] https://docs.northbeam.io/docs/creative-analytics.md
- Creative cards with thumbnail plus ROAS, thumbstop rate, CTR, retention, CVR; filter/sort on any metric across channels (Facebook, Google, YouTube, TikTok, Amazon, Shopify); attribution model selector; imports platform engagement metrics. Positioned to spot fatigue and scale winners.

### 2.10 MMM+ (media mix modeling) - [V] https://www.northbeam.io/products/mmm-plus ; [D] https://docs.northbeam.io/docs/mixed-media-modeling.md
- Claims: only MMM that ingests native MTA data; exogenous variables; promo and sales sensitivity; daily retraining and daily budget reallocation; Budget Planner (example $1M budget gives $1.9M-$2.0M predicted revenue); pre-spend planning for promotions; live daily forecast vs actual (example $576K spent of $600K budget, $945K vs $900K forecast, MER pacing); scale/diminishing-returns flags; browser dashboards shareable with agencies.
- Docs describe generic time-series regression on aggregate daily spend and revenue modeling promos and seasonality; channel/business level only (not campaign/ad); methodology for MMM+ not published on the product page. Optional add-on, Enterprise only.

### 2.11 Incrementality - [V] https://www.northbeam.io/products/incrementality ; [D] https://docs.northbeam.io/docs/announcements/incrementality.md
- Automated test design from spend, channel mix, conversion lag, KPIs; test vs holdout and geo tests; balanced groups; always-on validation; dynamic pacing/spend/cooldowns; results as incremental lift, incremental revenue, iROAS, calibrated ROAS; recommendations after each test; results can calibrate MTA and MMM. Methodology/duration/minimums not stated on page (guidance elsewhere: $150K-$200K/month spend). Optional add-on on Professional and Enterprise. Explainer: https://www.northbeam.io/answers/how-does-a-geo-holdout-incrementality-test-work

### 2.12 AI and agents - [D] https://docs.northbeam.io/docs/northbeam-ai.md ; https://docs.northbeam.io/docs/northbeam-mcp.md
- Northbeam AI in-dashboard chat on every plan: docs Q&A, questions on your own data (read-only; can change your own default attribution settings), file support tickets; Context Center (CSV/TXT/MD/JSON/YAML, 1 MB each, up to 100 docs per dashboard, 500-char description); Custom Instructions (personal and per-dashboard, 2,000 chars); weekly usage limit.
- Northbeam MCP server (all plans): read-only access to dashboards, attribution, spend, orders, product-level attribution via ChatGPT (paid plans), Claude (web/Desktop/Claude Code), any custom-connector client; login via normal Northbeam account, respects permissions.

### 2.13 Mobile app (iOS) - [V] https://www.northbeam.io/mobile-app
- Custom dashboards on mobile, ad review, benchmark and automation alerts, Overview and CEO dashboard samples. Android not mentioned. (Alert configuration docs page is a stub: "being built out".)

### 2.14 Data in/out, developer - [D] https://docs.northbeam.io/docs/exporting-data.md and API pages in llms.txt
- Inbound: pixel (Shopify, Shopify + custom backend, custom; purchase, identify, page view, custom events), Orders API (upsert/fetch/patch/aliases; hashed email/phone), SFTP orders upload, Shopify order sync, Spend API (daily and hourly, up to 1,000 records per call), spend sheet upload for unsupported platforms, DNS link (first-party domain).
- Outbound: Sales page export (CSV or GCS; schedule daily/weekly/monthly; no email delivery), Touchpoints Export (row-level, CSV to GCS/S3, select plans), Data Export API (attribution model/window/mode/level/breakdown, to link/GCS/S3), Orders Export (with product info), MCP.
- Looker: not mentioned in the docs; no built-in Google Sheets export (Apps Script on API, GCS connector, manual CSV). BigQuery/Snowflake only via files landed in GCS/S3; no setup support. No Looker connector found anywhere.
- Admin: SSO (self-serve, 2026-11), invite team, multiple dashboards, currency setting (see section 5).
- Docs also include channel changelog, troubleshooting guides (why numbers differ from Shopify/Meta, unattributed data, ROAS drop diagnosis), use-case guides, team playbooks (paid social, paid search, exec, email/SMS).

### 2.15 Services and ecosystem
- Media Strategy team (named strategists), onboarding/training, monthly/weekly benchmark reports; dedicated strategist on Professional+; CSM and Slack on Enterprise. https://www.northbeam.io/media-strategy
- Agency partner program: 20-30% off Pro/Enterprise for client brands, 10% year-1 revenue share via PartnerStack, co-marketing, Slack access, branded client dashboards, strategy calls, ad credits up to about $200K. https://www.northbeam.io/agency-partnerships
- Ad credits program (no Northbeam fee; over $750K across 11 partners): Snapchat $100K, Vibe $200K, MNTN $200K, X $100K, TikTok $60K, AppLovin $50K, Pinterest $25K, Universal Ads $25K, Paramount $15K, Rokt $15K, LiveIntent unspecified; results tracked via C+DV. https://www.northbeam.io/ad-credits
- Content: ~100 blog/product-news items, 17 "answers" pages, 13 competitor comparison pages, The Media Buyer weekly benchmark newsletter, 2025 Year in Review whitepaper, webinars (YouTube). https://www.northbeam.io/blog ; https://www.northbeam.io/answers ; https://www.northbeam.io/comparisons

## 3. Integrations

Marketing site logos (https://www.northbeam.io/integrations): Meta, Google Ads, Microsoft Advertising, Snapchat, Yahoo, X, Amazon Ads, Pinterest, TikTok, The Trade Desk, AdRoll, Criteo, MediaMath, MNTN, Tatari, Universal Ads, Klaviyo, Rakuten, GRIN, impact.com, Vibe; YouTube and AppLovin (Axon) named on feature pages; two logos unreadable. No ecommerce platform or warehouse listed there.

Docs channel guides (https://docs.northbeam.io/llms.txt): Amazon (Seller Central + Ads), AppLovin, Attentive (SFTP feed), Bliss Point by Tinuiti, Google + YouTube, Impact, Keynes, Klaviyo, LiveIntent, Meta, Meta and TikTok Shops, Microsoft, MNTN, Neon Pixel, Pinterest, Rakuten, Reddit, ROKT, Snapchat, Tatari, TikTok, TradeDesk (with/without REDS; C+DV), Universal Ads, Vibe, X; tracking guides for OpenAI Ads, Paramount, ShopMy, off-domain sites, non-integrated channels (Spend API + UTMs).

Store/checkout: Shopify (native), WooCommerce, Magento, custom builds via Orders API; non-Shopify checkout (e.g. ClickFunnels) needs Customer Success review; Pro/Enterprise needed for non-Shopify (pricing page). Subscription: Recharge-style order tags. https://docs.northbeam.io/docs/confirm-setup-requirements.md ; https://www.northbeam.io/pricing
Platform-level matrix of which channels provide API spend is an image only (not machine readable): https://docs.northbeam.io/docs/integration-matrix.md . Comparison pages cite "16 ad platforms" with verified views.

## 4. Pricing (public) - https://www.northbeam.io/pricing ; https://www.northbeam.io/answers/how-much-does-northbeam-cost ("current as of November 2026")

| Tier | Target | Starting price | Terms |
|---|---|---|---|
| Starter | under $1.5M/yr ad spend, Shopify | $1,500/month | month-to-month, usage-based |
| Growth | 7-figure brands, under $200K/month, wants agency | custom (quoted via agency) | via preferred agency partner; ad spend tier shown up to $2.4M/yr |
| Professional | up to $500K/month (page says up to $6M/yr) | $3,500/month | annual (or semi-annual billing) |
| Enterprise | over $500K/month ($6M+/yr) | custom | annual |

- Quote basis: ad spend, number of channels and stores, data volume in pageviews (high-traffic stores pay more); multi-store/international via sales.
- Ad credits: Growth up to $50K, Starter up to $100K, Professional up to $150K, Enterprise up to $200K (pricing page); answers page says Growth $50K and Enterprise $200K.
- Add-ons: Incrementality optional on Professional/Enterprise; MMM+ optional on Enterprise.
- Starter: independent first-party MTA, customizable dashboards, Apex, C+DV, MCP. Professional adds unlimited users/exports/integrations, any ecommerce platform, dedicated Media Strategist, more refresh options. Enterprise adds media buying guidance, CSM + Slack, optional hourly conversion data, granular touchpoint export, global/geo dashboards, custom e-com integrations. Growth: MTA, dashboards, MCP plus agency creative/strategy/media buying.
- Inconsistency: Starter's ad-credit/spend wording and Professional's "$500K/month" vs "$6M/year" differ between pages. Annual contract on Pro/Enterprise.

## 5. Not offered / weak (esp. for India D2C)

Absence is inferred from what was found, not an explicit vendor statement unless noted.
- India: no India market page, no INR listed. Reporting currency defaults to USD; foreign-currency reporting needs a support ticket and Northbeam config; supported currency list not published. https://docs.northbeam.io/docs/currency.md
- COD/RTO: no mention of cash on delivery, RTO, delivery-status, return-to-origin, or cash-collected revenue in any page read. Orders come from Shopify/Orders API; refunds/shipping/taxes handled via onboarding adjustments only. Third-party sources assert Northbeam does not handle COD failure; unverified. WebSearch result https://booleanmaths.com/resources/attribution-is-broken-indian-d2c
- Couriers/logistics, call workflows, WhatsApp/SMS sending, CRM/dialer: none. Messaging integrations are only Klaviyo and Attentive (as attribution sources); no WhatsApp channel, no Indian gateways (Razorpay etc.), no Shiprocket/courier data.
- Price: Starter $1,500/month (about Rs 1.25 lakh at an approximate Rs 83/USD; conversion is mine) and a stated floor of roughly $50K-$100K/month ad spend, which excludes most small and mid-size Indian D2C.
- Single data lens: attribution/ads-centric; no inventory, fulfilment, margin P&L (profit uses COGS for benchmarks only), no customer service, no order-confirmation workflow.
- Looker connector: not found; BI relies on file exports to GCS/S3; no Sheets export.
- Alerts: documented alert page is a stub; Profit Benchmarks doc says no automations/alerts (mobile app claims benchmark/automation alerts).
- Beta/limited: Apex optimization mostly beta (Meta) or closed beta (Snap); incrementality methodology details not public; MMM+ methodology not public.
- Cohorts: no dedicated cohort/retention product page found; only "Customer LTV" dashboard mentioned in FAQ and LTV attribution window.
- Forecasting: only inside MMM+ (Enterprise add-on).

## 6. UX ideas worth copying

1. Stoplight (green/yellow/red) benchmark tooltips on every metric, driven by a one-time guided "benchmark wizard" (baseline days, outliers, adopt) - https://docs.northbeam.io/docs/profitability-benchmarks.md
2. Cash Snapshot vs Accrual Performance named toggle with plain-language purpose labels (reporting vs media buying) - https://www.northbeam.io/answers/cash-vs-accrual-attribution-accounting
3. Recommended-settings callouts per dashboard in docs; saved views shared across team - https://docs.northbeam.io/docs/overview-page.md
4. Order-level journey explorer with per-touchpoint credit and quickfilters - https://docs.northbeam.io/docs/northbeam-30.md
5. Creative cards (thumbnail + metrics) replacing spreadsheets - https://www.northbeam.io/features/creative-analytics
6. Metrics Explorer one-click from any table row; built-in correlation (halo) analysis.
7. In-app AI assistant plus Context Center (uploaded brand/budget docs) and custom instructions; MCP for external assistants, read-only and permission-aware.
8. Conversion-lag tile (spend now vs revenue arriving later).
9. Pricing page that publishes entry prices, a "who it's for" spend threshold, and an explicit "not a good fit" list; honest competitor comparison pages ("gives the competitor a real win", dated, rechecked quarterly).
10. Docs organized outcome-first ("Diagnose a ROAS drop", "Reconcile Northbeam vs Shopify revenue", "Audit tracking before a big sale") and machine-readable llms.txt / .md pages.
11. Onboarding checklist: confirm requirements, pixel, orders, spend, channels, with "verify it's working" checks and "why doesn't it match Shopify" guides.
12. Ad-credit and agency programs as growth loops.
13. Mobile app with CEO dashboard and benchmark alerts.
14. Self-serve SSO and per-dashboard settings for multi-store setups.

## 7. Pages visited (via WebFetch)

Marketing: https://www.northbeam.io/ ; /pricing ; /products/multi-touch-attribution ; /products/mmm-plus ; /products/incrementality ; /integrations ; /features/profit-benchmarks ; /features/apex ; /features/clicks-and-deterministic-views ; /features/sales-attribution ; /features/metrics-explorer ; /features/product-analytics ; /features/creative-analytics ; /mobile-app ; /the-northbeam-difference ; /data-security ; /customer-stories ; /comparisons ; /answers ; /agency-partnerships ; /ad-credits ; /media-strategy ; /blog ; /answers/how-much-does-northbeam-cost ; /answers/who-is-northbeam-a-good-fit-for ; /answers/cash-vs-accrual-attribution-accounting ; /blog/how-does-northbeam-use-ai ; /blog/what-to-expect-when-switching-to-northbeam ; /blog/discover-clicks-deterministic-views
Docs: https://docs.northbeam.io/llms.txt (full index) ; /docs/getting-started-with-northbeam ; /docs/frequently-asked-questions ; /docs/changelog.md ; /docs/attribution-models.md ; /docs/integration-matrix.md ; /docs/exporting-data.md ; /docs/get-started/capabilities.md ; /docs/mixed-media-modeling.md ; /docs/northbeam-ai.md ; /docs/profitability-benchmarks.md ; /docs/sales.md ; /docs/orders-tracking.md ; /docs/overview-page.md ; /docs/northbeam-30.md ; /docs/subscription-analytics.md ; /docs/what-is-northbeam-model-comparison-tool.md ; /docs/northbeam-apex.md ; /docs/northbeam-mcp.md ; /docs/currency.md ; /docs/confirm-setup-requirements.md ; /docs/announcements/incrementality.md ; /docs/journey/set-up-and-track-alerts.md (stub)
Web search: "Northbeam changelog" (found only Northbeam 2.0 preview, June 2025) and "Northbeam India INR COD" (no first-party support evidence).
Not visited: /demo, /contact-us, support ticket form, partners.northbeam.io, individual case-study pages, individual blog posts beyond those listed, the 13 comparison pages individually, themediabuyer.northbeam.io, App Store listing, YouTube, legal pages (privacy, terms, gdpr, cookies). No dedicated "solutions" or "Forecasting", "Reporting/Looker", "Cohorts/LTV" product pages exist on the site as far as the nav and sitemaps show.
