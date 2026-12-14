# Triple Whale - feature inventory (researched 2026-12-14)

Method: read-only browsing of public pages via a Chrome tab (plus WebSearch). No sign-up, login, forms or downloads. Direct fetches were 403, so the browser was used.
Tags: **[V]** = vendor-claimed (marketing copy), **[D]** = vendor documentation/help-centre (factual spec, still vendor-authored), **[3P]** = third-party source, **[N]** = not found / not offered.
Nothing here is independently verified by hands-on use of the product. The in-app UI was not seen because that needs a login.
Marketing pages are thin on specifics, so feature detail comes mostly from the pricing comparison table and the help centre.

## 1. What it is, target customer, markets

- "The agentic marketing platform for ecommerce": measure what works, then let AI agents buy media, refresh creative and build landing pages. [V] https://www.triplewhale.com/
- Positioning has moved from "Shopify dashboard" to "AI operating system for ecommerce", with Moby AI at the centre. [V] https://www.triplewhale.com/pricing (FAQ)
- Scale claims, all [V]:
  - "65,000+" brands (the pricing FAQ says "more than 60,000").
  - $71B GMV tracked (attribution page).
  - $100B GMV and $25B ad spend tracked in the last 365 days; 85+ countries served (https://www.triplewhale.com/scale-operations).
  - Ramp ranking "#1 in marketing measurement" (home).
- Target customer, from the roles menu: Founder, Marketing Leader, Performance Marketer, Ops Manager, Data Analyst, Agency, Tech Partner. [V] https://www.triplewhale.com/pricing nav
- Tiers by size: Free for founders and small teams; Foundation for brands needing attribution; Automate for AI-first teams; Enterprise for omnichannel brands at scale (MMM, incrementality, retail data). [V] pricing.
- Platforms:
  - Shopify is the core platform. WooCommerce, BigCommerce and "Custom" (Magento, Salesforce Commerce Cloud and others) are listed. [V] https://www.triplewhale.com/our-integrations
  - Sonar setup for BigCommerce and WooCommerce is labelled Beta. [D] https://kb.triplewhale.com/en/collections/19645572-data
  - Support for headless Shopify and third-party checkouts exists. [D] KB Settings collection.
- Currency and markets:
  - Data is shown in the business's own currency. Foreign-currency data, including ad spend, is auto-converted. Historical conversion uses the period's average rate from OANDA. Changing the account currency recasts all history. [D] https://kb.triplewhale.com/en/articles/9590400-which-currencies-are-supported-in-triple-whale
  - The KB has "Shopify Markets in Triple Whale" and "Allocate Custom Expenses by Country". [D]
  - The pricing table lists Multi-Geo Reporting and Multi-Store Reporting. [V] pricing.
  - Ad credits shown on the pricing page are US-ad-platform oriented (MNTN, X, Snapchat, TikTok, Vibe). [V]
- Compliance: SOC 2 Type 2 stated for all tiers; SSO, audit logs and custom security review for Enterprise. [V] pricing FAQ. A Trust Center exists at https://trust.triplewhale.com (not opened). The KB has "Is Triple Whale GDPR compliant?" and 2-factor verification articles. [D]

## 2. Feature inventory by area

### Dashboards and metrics [D/V]
- Summary dashboard:
  - Pinned KPIs, filters, period comparisons, custom dashboards, dashboard sharing, and country filtering on the Summary page.
  - Source: https://kb.triplewhale.com/en/collections/19645565-summary
- Custom metric builder (no-code) and a no-code drag-and-drop dashboard builder. [V] pricing table
- SQL editor over raw data. [V] pricing table and https://www.triplewhale.com/business-intelligence
- Dashboard template library: "50+ templates" covering creative, benchmarks, LTV, site performance, organic and paid keywords, inventory and more. [V] pricing tooltip
- Moby can create dashboard widgets and "Gen UI" reports from a dashboard. [D] KB Summary collection
- Portfolio Performance dashboard (multi-shop; a multi-shop guide exists). [D]
- "Live Orders" view. Customer names can be blocked there. [D] KB Settings
- Real-time refresh: "updated every 15 minutes or less" (Free and all paid). [V] pricing tooltip
- Data retention: Free is 12 months; paid is unlimited. [V] pricing
- Global filters. [D]
- Multi-geo and multi-store reporting, covering profitability, marketing efficiency, shipping and product performance across stores. [V] pricing
- Business operations analysis: profit analysis, inventory management, operational efficiency. [V] pricing
- Inventory metrics exist. A KB article asks "Why does my inventory in Triple Whale differ from Shopify?". [D]

### Attribution and measurement [V/D]
- Triple Pixel:
  - Proprietary identity-resolution tech with an identity graph and server-side collection. [V] https://www.triplewhale.com/pixel
  - Claims: 40% more events than standard tracking; set up in under 10 minutes on supported storefronts. [V]
  - Mobile SDK, available as "partially" on Free. [V] pricing
  - Install guides for Shopify, WooCommerce, headless, third-party checkouts and third-party landing pages. [D]
  - Pixel Events Manager, custom events, traffic rules. [D]
- Attribution models: Linear All, Linear Paid, First Click, Last Click, Triple Attribution, Total Impact, and Clicks & Deterministic Views. The attribution page says "eight models". [V] pricing tooltip and https://www.triplewhale.com/attribution
  - Free gets first and last click only, and "Lifetime only" lookback.
  - Paid tiers get all models.
- Lookback windows: 1, 7, 14, 28 day and Lifetime. [V] pricing
- Total Impact Attribution: blends post-purchase survey (zero-party) data with tracked data. [V] pricing and attribution page
- Clicks & Deterministic Views: platform-verified view-through; supported platforms are shown as logos. [V]
- Post-purchase survey: native for Shopify, WooCommerce and BigCommerce, with custom survey mappings. "Light version" on Free. [D] KB Marketing Acquisition collection
- Attribution KB topics: UTM guides, non-integrated channel attribution, "Not Set" explanation, non-attributed conversions, portfolio attribution, CSV export of attribution data, a new attribution experience (Beta), and handling fees in the COGS column. [D] https://kb.triplewhale.com/en/collections/19645567-marketing-acquisition
- Affiliate and influencer tracking ("Affluencer Hub"). [D]
- Keyword-level attribution and search terms: organic only on Free, organic and paid on paid tiers. [V] pricing
- Social comment analysis and social monitoring. [V/D]
- Compass (Enterprise or add-on):
  - Unifies MTA, MMM and incrementality in one closed-loop system. [V] https://www.triplewhale.com/compass
  - MMM refreshed weekly, with saturation curves and halo effects. Retail and Amazon Vendor Central halo are covered. [V/D]
  - Forecasting and scenario budget planning "more than a week ahead", accounting for seasonality and holidays. [V]
  - GeoLift experiments, Meta Conversion Lift, scale-up and scale-down tests, Geo Pods. [D]
  - Confidence scoring, evidence links, incremental revenue reporting, auditable incrementality proofs. [V/D]
  - Marketing data scientists work with the customer. Bring-your-own MMM and warehouse connection are supported. [V]
- Benchmarks: industry and peer benchmarks, the "largest benchmark data set in ecommerce" [V]. Free public tool at https://benchmark.triplewhalelabs.com/. Anonymised peer groups, with a KB article asking "Can other brands see my data?". [D]
- AI Visibility (AEO): tracks brand mentions, citations and sentiment in LLMs. Free covers ChatGPT only; paid covers "All LLMs". The Free page also names Claude and Gemini. [V] pricing, https://www.triplewhale.com/free and https://www.triplewhale.com/ai-visibility

### Profit, COGS and finance [D]
- COGS imported automatically from Shopify or BigCommerce cost-per-item. Editable per product and per variant in Settings > Cost Settings. Optional bi-directional sync back to Shopify or BigCommerce. Amazon COGS supported. https://kb.triplewhale.com/en/articles/6953395-set-your-cogs
- Handling fees per product or as a fixed per-order fee.
- COGS tile breakdown: orders COGS, refund COGS and net COGS. Refund COGS lands on the refund date.
- Expenses: add custom expenses, shipping costs, payment-gateway costs, allocate custom expenses by country, assign expenses to non-integrated channels, custom categories. https://kb.triplewhale.com/en/collections/19645573-settings
- Net profit defined as Sales - Blended Ad Spend - Expenses - Refunds/Returns. [D] (KB search snippet from https://kb.triplewhale.com/en/articles/6119764-setting-up-your-expenses-in-triple-whale)
- Profit optimisation: Sonar Optimize can optimise Meta and Google campaigns for profit margin. [D] Data collection titles
- VAT: the KB has an article on whether VAT is included in Sales. [D] (answer not read)
- Marketplace costs: TikTok Shop marketplace fees, shipping and affiliate commissions are tracked separately. [V] https://www.triplewhale.com/product-updates, Dec 10 2026

### Marketing, ads and creative [V/D]
- Ad platform controls: change budgets, bids and statuses inside Triple Whale (Meta, Google, TikTok, Snapchat, Pinterest budget articles). Included on paid plans. [V/D] pricing and KB Creative Analysis collection
- Creative Analysis dashboard, with creative workflow, Media Manager (all creative assets in one place), competitor ad tracking and analysis, and Pinterest pin analysis. [D] https://kb.triplewhale.com/en/collections/19645568-creative-analysis
- Advanced audience data: Meta and TikTok breakdowns by geography, gender and device. [V]
- Free tools: Creative Diversity Grader, Competitor Ads Audit (https://competitor-ads-tool.triplewhalelabs.com/), AI Prompt Library. [V]
- Moby Creative Mode (add-on, included on Automate; marked "New") https://www.triplewhale.com/moby-ai/creative-mode [V]:
  - Builds a brand kit from store, products and past ads.
  - Five workflows: static ads, video ads (full AI video or the customer's own footage, with AI presenter, voiceover, captions and music), refresh fatiguing ads, remix winners, bulk launch.
  - Sizes 1:1, 4:5 and 9:16.
  - Launches to Meta, Google and TikTok.
  - Uses "all frontier creative models".
- Creative Studio: edit images, text and layers, create variations. [D]
- Moby Landing Pages: Shopify-native pages, on-brand, with reviews, urgency and buy box. https://www.triplewhale.com/moby-ai/landing-pages [V]
- Agentic media buying and Moby Actions: scale or pause budgets and launch campaigns. Approval-gated or within guardrails; every action is logged. https://www.triplewhale.com/moby-ai/actions [V]. Steps: teach Moby how the team buys media, build an autonomous playbook with thresholds, review recommendations with evidence, then let it run. [V]
- Usage stats claimed: 1M+ conversations, 100K+ automations run, 200K+ creatives generated, 15K+ actions taken. [V]
- Growth Engine: organises marketing work around goals, action controls and learning. The case study cites "Growth Engine" (True Classic: 36% higher ROAS). [V/D]

### Customer, LTV, cohorts, segments [V/D]
- LTV and cohort analysis, filterable by segment. Compare retention, payback and LTV across cohorts, channels and products. [V] https://www.triplewhale.com/retain-customers
- Customer Segments, including RFM-style (a Simba Sleep case study cites RFM segments), segment builder, and customer journeys. [V/D]
- Segment syncing to ad and retention platforms (Retention add-on; included on Automate and Enterprise). KB mentions syncing segments to Snapchat. [V/D]
- Product analytics with category, item and SKU level ROAS and LTV, plus "product journey" analysis. [V/D]
- Subscription analytics for Shopify: Recharge, Skio, Stay AI; subscription order tags. [D]
- Email and SMS attribution table and Email/SMS analytics. [D]
- Funnel, path, site search and page-speed analytics (Conversion add-on): custom events, path and funnel analysis, site search analytics, core web vitals. [V] pricing

### Retention and lifecycle [V]
- Sonar Send: more onsite behaviour tied to customer profiles so Klaviyo or Attentive abandoned-cart, browse and checkout flows reach more shoppers. Claims 15% more flow revenue and "10x return"; "launch in under 5 minutes". Included with all paid plans. https://www.triplewhale.com/sonar-send
- Sonar Optimize: enriched first-party conversions sent through CAPI/server-side to ad platforms, plus Triple Whale attribution passback ("Meta Custom Attribution"). Claims +11% median ROAS overall (+13% Meta, +14% Google, +8% TikTok). https://www.triplewhale.com/sonar-optimize
- Sonar Optimize destinations: Meta, Google, TikTok, Pinterest, Snapchat (3PO), Reddit, X, AppLovin, Microsoft Advertising, ChatGPT Ads, Realize. [D] KB Data collection
- Moby can create win-back campaigns. [V]
- WhatsApp or SMS sending is not native; flows run through Klaviyo, Attentive and Omnisend. See section 5.

### Inventory, operations, shipping [V/D]
- Ops use-case page: Moby forecasts revenue and product demand with inventory coverage, tracks plan vs actual, and schedules recurring reports. https://www.triplewhale.com/scale-operations [V]
- Automations can produce "inventory POs" (inventory purchase orders). [V] pricing FAQ
- Shipping and fulfilment integrations: ShipBob, ShipStation, ShipHero. Costs flow into profit. [V/D]
- Operations add-on exists, since the product updates filter lists "Operations add-on". [V]

### Forecasting [V]
- Moby-driven revenue and demand forecasting (ops page).
- Compass MMM forecasts and scenarios.
- No standalone forecasting product page was found.

### Reporting and alerts [V/D]
- Automated reports to email or Slack (paid tiers). [V] pricing
- Moby Automations: daily pacing, weekly summaries, monthly recaps, KPI and anomaly alerts, creative-fatigue and spend monitoring. [V] https://www.triplewhale.com/moby-ai/automations
- Dashboard sharing. CSV or Google Sheets export (automated or on demand). [V/D]
- Moby Artifacts and Mini Apps: dashboards, briefs and reports as "living artifacts". [V/D]

### AI assistant: Moby [V/D]
- Moby Chat for analytics in plain English, with Web Search and "Web Desktop" (visual browsing of sites). [V] pricing
- Context engine: semantic layer, industry benchmarks, expert playbooks, guardrails, brand vault, measurement layer. https://www.triplewhale.com/moby-ai
- Multi-model: routes work across OpenAI, Anthropic, Google, xAI; Automate gets the full model library with early access to frontier models. [V]
- Moby in Slack. [D]
- Triple Whale MCP: read-only, connects to Claude and ChatGPT. Included in Foundation and up. It is not the same as API access. [D] https://kb.triplewhale.com/en/articles/16046642-understanding-triple-whale-plans-foundation-automate-and-enterprise
- Moby Audiences (build and sync segments through Moby). [V]
- Moby Specialists are listed as Automate-tier, "as available". [D]
- Context Engineering Support (add-on): the Triple Whale team builds custom agents and automations. [V]
- Moby usage is metered by plan: "Explore Moby" on Free, "Use Moby daily" on Foundation, "Run Moby at scale" on Automate, "Enterprise grade" on Enterprise. Foundation and Automate differ in monthly allowance (Automate "5x more"). Billing groups with shared Moby usage exist. [V/D]
- Agents for brands and for agencies: https://www.triplewhale.com/moby-agents and /moby-agents-agencies (links seen, not opened).

### Data export, warehouse, API [V/D]
- Managed data warehouse ("Data Platform"): lifetime storage, SQL, dashboards or Moby on top. https://www.triplewhale.com/data-platform
- Data Warehouse Sync (add-on): BigQuery, Snowflake, Redshift per the pricing tooltip. Integration lists show Snowflake, BigQuery, Google Cloud Storage and AWS S3. [V]
- Data-In API (ingest ads, orders, subscriptions, products and more) and Data-Out API. External revenue data upload. API keys. https://triplewhale.readme.io/ (not opened)

### Team, permissions, security [D]
- Unlimited users on all plans; the Free plan is also listed as unlimited users in the comparison, with a cell of "10" in the extracted text (unclear). [V] pricing
- Role-based access (Foundation and up). User permissions, invites, multi-business accounts, 2FA, change account owner. [D] https://kb.triplewhale.com/en/collections/19645573-settings
- Enterprise adds SSO, audit logs and custom security review. [V]

### Mobile app [D]
- iOS and Android apps with all desktop dashboard features and home-screen widgets for pinned metrics. https://kb.triplewhale.com/en/articles/8195139-free-plan-mobile-apps
- The pricing table lists the Mobile App on every plan.

### Support [V]
- Live chat on all tiers. A dedicated CSM applies to qualifying accounts ($10M+ GMV). A dedicated implementation specialist applies to qualifying accounts. White-glove data science is an add-on. https://www.triplewhale.com/pricing
- Claimed setup time: about 15 minutes with no engineer. [V]

## 3. Integrations (60+ claimed) [V]
Source: https://www.triplewhale.com/our-integrations (tile alt-text; categories taken from the page headings).
- Business platform: Shopify, WooCommerce, BigCommerce, Custom (Magento, Salesforce Commerce Cloud, others).
- Advertising: Meta, Google Ads, Snapchat, AppLovin, TikTok Ads, Rokt, Outbrain, AdRoll, Microsoft Ads, Taboola, LinkedIn, Pinterest, X, Walmart Connected Ads, StackAdapt, Reddit, Criteo, ChatGPT Ads, Amazon Ads (NA, EU, FE). LiveIntent was added Dec 2026 (product-updates).
- Marketplace: Amazon Sales (NA, EU, FE), Walmart Marketplace, TikTok Shop. Amazon Vendor Central is in the KB.
- Email, SMS and social: Klaviyo, Attentive, Omnisend, Yotpo (email), Meta Social, TikTok organic.
- Analytics: Google Analytics, Google Search Console.
- CTV: MNTN, Vibe. Podscribe appears in the KB.
- Subscription: Recharge, Skio, Stay AI (KB).
- Post-purchase survey: Fairing, KNO; Triple Whale's native survey also exists.
- Shipping: ShipBob, ShipStation, ShipHero (KB).
- Team collaboration: Slack, Google Sheets.
- Customer service: Gorgias.
- Reviews: Yotpo Reviews, Okendo.
- Influencer and affiliate: Rakuten, Partnerize, Pepperjam, Impact, Awin, Superfiliate, Grin, ShopMy (KB). Tracked through Affluencer Hub.
- Merchandising: Kimonix.
- Data warehouse: Snowflake, Google Cloud Storage, AWS S3, BigQuery.
- Data In: custom API.
- Other: Tapcart and Fuego (KB guides).
- Not seen: any Indian courier, payment gateway or marketplace (see section 5).

## 4. Pricing [V/3P]
Official page: https://www.triplewhale.com/pricing. No dollar figures are published for paid plans.
- Free: $0. No credit card. Includes:
  - Founders Dash style real-time view of the whole business, first- and last-click attribution and lifetime lookback only.
  - Basic Moby, 12-month data retention and a mobile app.
  - AI visibility for ChatGPT only.
  - A "light" post-purchase survey.
  - A partial Triple Pixel.
  - A free ad-credit programme from partners.
- Foundation (CTA "Book a walkthrough"):
  - Multi-touch attribution with all models and windows.
  - Moby analyst, MCP access, Sonar, live dashboards and role-based access.
  - Dashboard templates, custom metrics, the SQL editor and segment builder.
- Automate ("Recommended"; CTA "Book a walkthrough"):
  - Everything in Foundation, plus agentic media buying, the agentic ad creator and video editor, and Moby landing pages.
  - Scheduled automations, the full AI model library, and 5x Moby usage.
  - Retention, Conversion and Creative Mode are included.
- Enterprise ("Contact sales"):
  - Everything in Automate, plus Compass (MMM, incrementality, MTA), retail data, dedicated data science support, custom integrations, SOC 2 Type 2 and SSO.
- Add-ons: Retention, Conversion, Creative Mode, Compass and Data Warehouse Sync (all "Talk to sales"), plus White-Glove Data Science and Context Engineering Support.
- Billing basis: price depends on annual GMV and package. Every paid plan has unlimited users and unlimited stores. Foundation, Automate and Enterprise are 12-month subscriptions, billed monthly or annually with "two months free". Annual prepay locks the GMV tier for the year. Tier moves happen automatically as revenue grows, with notice. [V] FAQ
- Trial: no free trial of paid plans was found; the Free plan serves as the entry point and demos are sales-led.
- Third-party price points (not vendor-confirmed, dated snapshots, may be stale) [3P]:
  - Foundation starts at about $219/month (or $2,190/year) for under about $250K GMV, and about $549 at $1M to $2.5M GMV.
  - Foundation is about $1,129 at $5M to $7.5M GMV and about $2,529 at $15M to $20M GMV.
  - Automate starts at about $749/month (or $7,490/year) and runs to about $4,199 across the same bands.
  - Sources, from a web-search summary and not opened: weltpixel.com/pages/compare-triplewhale, venon.io/blog/triple-whale-pricing, getkanal.com/blog/triple-whale-pricing.
  - A legacy page exists at https://triplewhale.com/pricing-old.

## 5. What is NOT offered or is weak
Absence is inferred from the public pages. Nothing below is a stated vendor limitation unless marked.
- India: no India-specific page, INR mention, Indian courier or payment integration appeared in the integrations list, pricing page or KB titles reviewed. [N]
  - Currency is supported generically via OANDA conversion into the store currency. [D]
  - Pricing and ad credits are US-style (USD).
  - A competitor, BooleanMaths, claims Triple Whale has limited native RTO support and does not model Indian COD fees or reverse shipping. This is a competitor claim and unverified. https://booleanmaths.com/triple-whale-vs-booleanmaths [3P]
- COD and RTO: no COD, RTO, NDR or address-verification feature was found. Shipping-cost inputs are generic (ShipBob, ShipStation, ShipHero and manual shipping costs). [N]
- Courier or logistics data: no Shiprocket, Delhivery, Shipway or similar integration. [N]
- Call centre or CRM workflows: none. Support integration is Gorgias only (ticket count and response metrics). There is no dialer, call-outcome or lead workflow. [N]
- WhatsApp: no WhatsApp channel or integration found. Messaging is via Klaviyo, Attentive and Omnisend. [N]
- Platform focus: Shopify-first. Third-party reviews note limited native visibility into non-Shopify revenue. [3P] (WooCommerce, BigCommerce and Sonar-on-those are Beta.)
- Paid depth is gated:
  - Full attribution models, lookbacks, SQL and warehouse export are paywalled.
  - MMM and incrementality are Enterprise or add-on only.
  - Warehouse sync is an add-on.
  - Moby usage is metered.
- Pricing is opaque and GMV-tiered, with 12-month contracts.
- MCP is read-only and is not an API. [D]
- Agent actions can change live ad accounts. The vendor itself warns about this. [D]

## 6. UX and design ideas worth copying
- Summary page with pinned KPIs, tile click-through breakdown (COGS tile opens orders vs refunds vs net), and mobile home-screen widgets of pinned metrics. [D]
- Approval-gated actions: Moby prepares an action with evidence, you approve, reject or adjust, and every action is logged. Autopilot works only inside guardrails (thresholds, exclusions, action limits). [V/D]
- "Describe the job once, runs on a schedule" automations. Any chat can become a recurring automation. Each automation has its own thread of runs and outputs. [V]
- Guided workflows without prompt writing: click through a few choices (sizes, variants, footage source), with the agent's step and tool count shown ("Thought for 142 seconds, 18 steps"). [V] Creative Mode page
- Fatigue finder: list ads with the lowest ROAS above a minimum spend, select them, and click Refresh. [V]
- Plan comparison table with plain-language tooltips on every row, plus "Add on" and "Included on" chips for power-ups. [V]
- ROI calculator on the Sonar Send page (enter flow revenue, see incremental revenue). [V]
- Benchmarks built into attribution ("how you compare"). Public free tools (benchmarks, competitor ads audit, creative diversity grader, AI prompt library) as lead magnets. [V]
- Product-updates page filterable by category, availability (GA, Limited, Coming Soon) and month. https://www.triplewhale.com/product-updates
- Help centre organised by job-to-be-done (Summary, Marketing Acquisition, Creative Analysis, Website Conversion, Customer Retention, Discovery, Data, Settings). https://kb.triplewhale.com/
- Daily Moby pacing report posted to Slack each morning, shown as the pricing-page illustration. [V]
- Dismissible webinar banner and one-field "work email" CTA. [V]
- Customer-quote carousel with one hero metric per quote (e.g. "+130% YoY ROAS", "$300K+ flow revenue"). [V]

## 7. Pages visited
Browser (read) - triplewhale.com:
- / (home; partial text)
- /pricing (full tree and FAQ)
- /attribution
- /pixel
- /sonar-send
- /sonar-optimize
- /analytics
- /business-intelligence
- /our-integrations
- /moby-ai
- /moby-ai/actions
- /moby-ai/automations
- /moby-ai/creative-mode
- /moby-ai/landing-pages
- /compass
- /data-platform
- /ai-visibility
- /free
- /retain-customers
- /scale-operations
- /product-updates
- /case-studies (index only)

Browser (read) - kb.triplewhale.com:
- Home
- Collections: Summary, Marketing Acquisition, Creative Analysis, Customer Retention, Settings, Data
- Articles: 9590400 (currencies), 6953395 (COGS), 8195139 (free mobile app), 16046642 (plans)

WebSearch only (snippets; pages not opened):
- Triple Whale KB expenses article and other KB hits
- weltpixel.com, venon.io, getkanal.com, coupler.io, booleanmaths.com, dropcowboy.com, g2.com and trustpilot snippets

Seen as links but NOT opened (gaps):
- /mmm (marketing-mix-modeling), /acquire-shoppers, /convert-visitors, /moby-chat, /moby-agents, /moby-agents-agencies
- Role pages: /founder, /marketing-manager, /performance-marketer, /ops-manager, /data-analyst, /agency, /tech-partner
- /blog, /reports-guides, /newsletter, /events, /webinars, /creative-diversity, /ai-prompt-library
- Individual case studies: trueclassic-realeyes, travelpro, origin, brightland
- triplewhale.readme.io (developer docs), trust.triplewhale.com (security), /about
- No dedicated comparison or "vs competitor" pages were located on the site.
- Summary-dashboard metric lists, the exact customer-journey and LTV UI, and forecasting UI were not visible without a login.
