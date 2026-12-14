# CleverTap - feature inventory (research for D2C dashboard comparison)

Researched 2026-12-14, read-only. Method: WebFetch (page-to-markdown plus extraction) and WebSearch. Browser tools were not used (WebFetch worked on all pages). No forms, logins, demos or downloads. All figures are **vendor-claimed** unless marked "verified". Nothing was independently verified (no product access). Page text is summarised by an extraction model, so exact wording may differ from the page.

---

## 1. What it is, target customer, scale

- **What**: All-in-one customer engagement / retention platform (analytics + segmentation + journeys + multi-channel messaging + AI decisioning + loyalty), positioned around customer lifetime value. Homepage theme "Intelligence in every Interaction", "Live 1:1 Personalization", "Truly CleverAI". (https://clevertap.com/) - vendor-claimed
- **Target verticals** (homepage and nav): E-commerce/retail, Subscriptions/OTT, Financial services, Gaming; mobile-app-first businesses. E-commerce page sub-verticals: Retail, Travel & Ticketing, On Demand. (https://clevertap.com/, https://clevertap.com/ecommerce/)
- **Scale claims** (vendor):
  - "Trusted by 2000+ brands" (homepage and nearly every page). An older search snippet showed "10,000+ global brands" - inconsistent over time. (https://clevertap.com/)
  - 300B+ push notifications per month (https://clevertap.com/omnichannel-engagement/push-notifications/)
  - 10bn+ emails per month (https://clevertap.com/omnichannel-engagement/email-marketing-platform/)
  - 2bn+ SMS per month (https://clevertap.com/omnichannel-engagement/sms-marketing-platform/)
  - 2 million+ WhatsApp messages monthly (https://clevertap.com/omnichannel-engagement/whatsapp-business-api-solution/) - looks low next to other channels, treat with caution
  - TesseractDB: 50B+ user actions processed daily, 10-year lookback, "unlimited data points per user", 12 patents (https://clevertap.com/tesseractdb/). A comparison blog says "up to 10,000 data points per user per month" (https://clevertap.com/blog/clevertap-vs-moengage/) - the two claims conflict.
- **Recognition (vendor-cited)**: Gartner Magic Quadrant Leader, Personalization Engines 2026; IDC MarketScape Leader (AI-Enabled CDP 2026; Agentic Marketing 2026); Forrester Wave CCMH 2024 "Strong Performer"; G2 Mid-Market Leader / Best Estimated ROI badges. (https://clevertap.com/, https://clevertap.com/ai/, https://clevertap.com/blog/clevertap-vs-moengage/)
- **Company**: CleverTap Private Limited (formerly WizRocket); HQ San Francisco; offices incl. Mumbai, Bengaluru, Singapore, Dubai, London, Jakarta. Site in EN/PT/ES/TR. (https://clevertap.com/)
- **Customer-lifecycle claims**: 10x onboarding boost, 6x faster time-to-purchase, 3x repeat purchases (label pairing ambiguous). (https://clevertap.com/orchestration/)
- **Ecommerce headline stats**: 36% more activations, 1.6x orders, 20% less churn (no basis given). (https://clevertap.com/ecommerce/)

---

## 2. Complete feature list by area

### 2.1 Customer data and analytics (https://clevertap.com/customer-data-and-analytics/, https://clevertap.com/behavioral-analytics/user-profiles/, docs nav at https://docs.clevertap.com/docs/getting-started)
- Unified customer profile: attributes + event history + sessions; up to 10 years history (TesseractDB). Ingestion from apps, web, CRM, other platforms.
- Report types: **Funnels** (drop-offs, conversion drivers), **Flows** (actual user paths), **Cohorts** (signup/behaviour cohorts, retention), **Trends / KPI**, **Pivots** (multi-dimension), **Event Analytics**, **Session Analytics**, **Stickiness** (engagement frequency), **RFM Analysis** (recency/frequency/monetary scoring, shows movement between groups over time), custom metrics, customizable dashboards ("Boards", "Boards 2.0" in docs), ready-made reports.
- Docs also list: **Real Impact**, **Anomaly Detection**, **Analytics Alerts**, **Ask** (AI querying), Session Analytics, schema management, "Find People".
- AI-assisted self-serve exploration / report building.
- Docs: segments can filter the entire dashboard including analytics (https://docs.clevertap.com/docs/segmentation).

### 2.2 Segmentation (https://docs.clevertap.com/docs/segmentation, https://docs.clevertap.com/docs/getting-started)
- Segment types: Past Behavior, Live User, Custom List, Partner segments. Criteria: actions performed, actions NOT performed, profile properties.
- NextGen Segment Builder: segmentation rules incl. User Bucket and Global Exclusion Filter; API-created/updated segments; manage unused segments; segment trends; goals running on segments, incl. "Intent-Based Segment goals".
- Dynamic micro-segments from history + real-time actions. Real-time behavioural segmentation is in all plans; automated segmentation (Pro+), Segment Builder with AI (Pro+; token-based) per pricing page. (https://clevertap.com/pricing/)
- RFM as a built-in analysis/segment feature; third-party doc snippet (2019 whitepaper) describes ready-made automated RFM segments. The RFM docs URL I guessed returned 404, so score thresholds/bucket names are NOT verified.
- Predictive segments (below).

### 2.3 Predictions (CleverAI Predictions) (https://clevertap.com/ai/cleverai-predictions/)
- Ready-made: conversion, retention, uninstall; examples: propensity to buy, churn, renewal, dormancy. Custom goal-based predictions.
- Output: High / Medium / Low likelihood bucket per user; usable as segment, combined with demographic/geo/behaviour filters.
- Explainability: top rules per prediction ranked major/moderate/minor (recency/frequency-style rules).
- Control-group vs target comparison per bucket; dashboards of distribution/trends.
- Refresh: model every 15 days, user score every 24 hours.
- Plan: Ultimate only (pricing page), consumes "Blocks".

### 2.4 Recommendations (https://clevertap.com/ai/recommendations/)
- Ready-made: Trending, Popular, Best Sellers, Based on What You Viewed, More Like These. Custom: Rule-Based, Content-Based, Hybrid.
- Catalogs via API or feed; scheduled and real-time (inventory) updates. Cold-start handling for new users and new products.
- Delivered across push, email, in-app, WhatsApp, web. Ultimate plan only. Etigo claims 100% gross-transaction increase (vendor testimonial, https://clevertap.com/ai/).

### 2.5 Journeys / orchestration / decisioning (https://clevertap.com/orchestration/, https://clevertap.com/ai/)
- Drag-and-drop no-code Journey Builder; behaviour triggers; lifecycle coverage (onboarding, time-to-purchase, repeat). Docs: conditional split, IntelliNode, journey performance reports, operations/edit/use cases. Journey Builder is **Ultimate only** per pricing comparison (inferred from table, partial).
- **IntelliNODE**: multi-path experimentation / optimises when, how, how often to message; testimonials say it replaced many journeys with one.
- **IntelliTime** (best send time; Zee5 claims 60% CTR lift), **IntelliChannel** (channel choice), **IntelliAB** (all plans).
- **CleverAI** engine: goal + guardrails, "Assisted / Optimized / Agentic" levels; **Tesseract Decisioning Engine** (1:1 ranking in same request); **Lifecycle, Campaign, Variant Decisioning Agents** (next-best action / campaign / variant per user); **CleverAI Studio** (conversational copilot); **CleverTap MCP Server**; clean-room enrichment mentioned. (https://clevertap.com/ai/)
- Docs "CleverAI": Agent Hub, Creator Agents (Scribe, Image Creator), Intelligent Agents, Workflow Agents, Product Catalog.
- **Scribe**: AI copy generation (push, email subject lines, SMS, WhatsApp). **Image Creator**.

### 2.6 Campaigns (docs nav https://docs.clevertap.com/docs/getting-started)
- Delivery options, approval workflow, reports, control groups, advanced capabilities, content manager, Liquid-style tags for personalization (Libas case: "Liquid Tags" normalise messy data), External Trigger, Bulletins, Reminders, Catalogs.

### 2.7 Channels (per-channel pages)
- **Push** (https://clevertap.com/omnichannel-engagement/push-notifications/): no-code rich push (image/video/audio/GIF/buttons/carousel), timers, A/B & multivariate, triggered/drip, App Inbox copy, **RenderMax** (claims up to 90% render rate incl. Chinese-OEM Android), Pull Notification (delivers missed pushes after battery optimisation), delivery/open/CTR/conversion metrics, ROI attribution, opt-in prompting.
- **Email** (https://clevertap.com/omnichannel-engagement/email-marketing-platform/): drag-drop builder, AMP for Email (forms, carousels, quizzes), Gmail Annotations, A/B with auto-winner, send-time/frequency optimisation, managed SendGrid or bring-your-own ESP, dedicated IPs + warm-up, SPF/DKIM/DMARC, Gmail Postmaster help, spam/inbox-placement diagnostics, list sunsetting, one-click unsubscribe/preference centre, auto UTM, post-click revenue attribution. Claims Apna scaled campaigns ~30x.
- **SMS** (https://clevertap.com/omnichannel-engagement/sms-marketing-platform/): GSM-7/UTF-8 and part counter, URL shortening, templates, two-way replies into workflows, RCS-to-SMS fallback, multi-gateway failover, DND hours, keyword opt-in/out and consent logging, BYO aggregator. **No mention of India, DLT or TRAI on the page** (verified absence on that page).
- **WhatsApp** (https://clevertap.com/omnichannel-engagement/whatsapp-business-api-solution/): official WABA provider (native, no middleware), multi-number/WABA, template sync with Meta, quick replies, LTO templates with countdown, carousel up to 10 cards, rich media, agent dashboard for live chats, auto-replies/keyword triggers, human handoff to third-party CRM tools, connectors for Vonage, Gupshup, Exotel, Haptik, Open API; abandoned-cart reminders with product image, price and buy button; sends/reads/clicks/conversions + event attribution. Claims 3x conversion, 50% delivery boost (no baseline).
- **In-app** (https://clevertap.com/omnichannel-engagement/in-app-messages/): interstitial, banner, survey, custom-code templates, gamified (Spin the Wheel, Scratch Card), drag-drop builder, frequency caps, priority, Nth-occurrence triggers, A/B, soft push-permission prompt.
- **Web** (https://clevertap.com/omnichannel-engagement/web/): web push, pop-ups (NPS/rating templates), exit intent, native display (on-site personalisation + recommendations), web inbox, A/B. Claims 20% less cart abandonment.
- **RCS, App Inbox, Native Display, Signed Call/voice (call masking mentioned in SMS page alt text), Reminders** also listed (homepage, orchestration page). Not individually fetched: RCS, Reminders, Mobile Channels, Signed Call.

### 2.8 Product Experiences / remote config (https://clevertap.com/product-experiences/)
- Map app/web UI and functionality to remote variables, audience overrides without SQL/code, A/B on UI variables, roll out winner. E-com example: remotely reorder home-screen layout. Tesco +3.3% add-to-cart; MyPostcard +317% sign-ups (vendor). Pro+ add-on.

### 2.9 Promos and loyalty (https://clevertap.com/promos-loyalty-points-rewards-platform/)
- Coupons (bulk/single-use, per-SKU/cart discount, validity windows, per-user limits), loyalty points (Promised/Active/Redeemed/Expired states, expiry, conversion rate, reversal, wallet APIs, referral/milestone), partner voucher upload and assignment with fallback when codes run out, cashback, loyalty tiers, budget caps and frequency limits, reward ROI/redemption/cost reporting. Claims: 70% more repeat purchases, 5x conversion, 20% AOV (no baseline). Add-on on all plans.

### 2.10 Experimentation (https://clevertap.com/experiment-optimization/)
- A/B on copy, CTA, creative, timing; UI-variable tests in app/web; control groups in campaigns (docs); AI picks content/channel/timing/frequency. Multivariate is mentioned on channel pages, not on this page.

### 2.11 Platform, access and security (https://clevertap.com/security/, https://clevertap.com/pricing/)
- Claims GDPR, CCPA, SOC 2 Type II, ISO 27001, HIPAA; pricing page adds ISO 27017 and CSA STAR Level 2. Trust Portal. 2FA, role-based access, IP restriction, campaign approval workflow, encryption at rest, localized AWS data residency. PII encryption/tokenisation is a paid add-on. SSO/pen-test/retention not stated on the page.
- Data retention: 3 years (Core, Pro), 10 years (Ultimate) (https://clevertap.com/pricing/).

---

## 3. Integrations and channels

Source: https://docs.clevertap.com/docs/getting-started (partner guide nav) and https://clevertap.com/partners/.
- **Ecommerce**: Shopify (all plans, no-code), VTEX. Magento has a docs page (search result) but not in the nav I saw. WooCommerce not seen. Shopify details (https://docs.clevertap.com/docs/shopify): Web SDK events Page Browse, Product Viewed, Searched Product, Added To Cart, Removed from Cart, Customer Registered/Logged In/Out; webhook events for customers, checkouts (create/update/delete), draft orders, orders (create/update/cancel/fulfil/partial), Order Paid, fulfilments; "Charged" event from Order Paid or Created. **Webhook and Charged events are captured only for logged-in users.** Properties: email, phone, tags, city, orders count, total spent, last order id, marketing consent flags (email/SMS/WhatsApp), currency etc. Third-party: Shopflo (checkout) has a CleverTap integration (https://shopflo.com/help/clevertap-setup).
- **CDP/ETL**: Segment, mParticle, RudderStack, Tealium, Hightouch, Census, Treasure Data, Boltic, Nexla.
- **Warehouses**: BigQuery, Snowflake, Databricks, Redshift, Microsoft Fabric (import scheduling + export). Also S3/Azure/GCP file imports, CSV upload, SFTP, REST import/export APIs, Amazon EventBridge.
- **Attribution/analytics**: AppsFlyer, Adjust, Branch, Singular, Airbridge, AppTrove; Amplitude, Mixpanel, PostHog.
- **CRM**: Salesforce, HubSpot, Zoho forms, LeadSquared, Freshsales, Pipedrive.
- **Messaging providers**: about 30 SMS and about 25 WhatsApp providers (Gupshup, Exotel, Vonage, Haptik, ValueFirst), RCS, Telegram/Slack/LINE/Discord/Sendbird.
- **Email**: SendGrid, Amazon SES, Mandrill, Postmark, SMTP; Clearout/Kickbox validators.
- **Ads/remarketing**: Facebook, Google Ads, TikTok audiences.
- **Loyalty/payments/support/other**: Loyalty Lion, Talon.One, Voucherify, Yotpo; RevenueCat, Qonversion, Purchasely; Zendesk; Zapier, n8n, Pipedream; Truecaller video caller ID; weather (AccuWeather, OpenWeather); webhooks.
- Channels summary: push, email, SMS, WhatsApp, RCS, in-app, web push/pop-up, app inbox, native display, voice (signed call), remarketing audiences.

---

## 4. Pricing (https://clevertap.com/pricing/) - partially public

| Plan | Public price | Notes |
|---|---|---|
| Core | Rs 8,000 list; promo Rs 2,000/month (50% off 6 months, 75% off 12 months); MAU tiers up to 5k, 20k, 40k, 60k, 80k, 100k, 100k+ (page does not say which tier the promo price applies to) | Self-serve, 30-day free trial; ~600+ AI tokens; real-time behavioural segmentation, omnichannel, experimentation and analytics; 3-year retention |
| Pro | Not shown (get demo) | Adds automated segmentation, in-depth insights, IntelliTime, IntelliChannel, Segment Builder, personalisation across touchpoints; 3,000-5,000+ tokens; 3-year retention |
| Ultimate (recommended) | Not shown | Adds Journey Builder, IntelliNODE, Recommendations, Predictions, agentic orchestration, 1:1 personalisation, approval workflows, advanced RBAC, dedicated CSM/TAM; 6,000+ tokens; 10-year retention |

- Add-ons (price not listed): WhatsApp, Email, Promos and Rewards (all plans); RCS, Product Experiences, Reminders (Pro+); Decisioning Agents (Ultimate); plus Bulletins, Linked Content, Geofencing, data exports, PII encryption.
- Tokens (pooled, never expire, top-up via CSM) power AI copy/image/segment generation; "Blocks" meter Recommendations/Predictions.
- Pricing basis "MAU or Data Points depending on commercial model." Taxes extra. The matrix checkmarks are images, so plan-to-feature mapping above is inferred and partial. Banners: 75% off for startups (Black Friday), Braze-switch offer. Currency shown in Rs, so the India page may be geo-localised.

---

## 5. What CleverTap does NOT do for an Indian D2C brand

Based on the absence of these topics across every page and docs nav I read (absence of evidence, not proof; not exhaustive since I could not log in).
- **Profit / contribution margin**: no COGS, gross margin, shipping, payment-fee or net-profit reporting. Analytics are behavioural plus campaign-revenue attribution. The Shopify "Charged" event carries order value only.
- **COD / RTO**: no COD-vs-prepaid risk scoring, RTO prediction, or COD confirmation workflow found. (Its predictions are conversion/churn/uninstall.) You could send a WhatsApp COD-confirmation yourself, but nothing is productised.
- **Courier / logistics**: no courier performance, NDR, delivery-status or shipment tracking views. Shopify fulfilment webhooks are ingested as events only.
- **Ad spend / ROAS / CAC**: no ad-cost import, blended ROAS or CAC. Only audience push-out to Facebook/Google/TikTok remarketing, plus attribution-partner integrations (AppsFlyer etc.) for installs.
- **Human call queue / agent calling**: no outbound call-task queue, dispositions or do-not-call workflow. WhatsApp offers a live-chat agent dashboard and handoff to third-party tools; voice appears only as call masking / Signed Call / Truecaller caller ID.
- **India SMS DLT** is not described on the SMS page.
- Ecommerce page does not even list cart/browse abandonment, back-in-stock or price-drop as named use cases (though WhatsApp page mentions abandoned-cart reminders and Libas used abandonment segments).
- Mobile-app-first design: strongest with SDK/app events; Shopify web integration is lighter (logged-in-only order events).
- Price is not shown for Pro/Ultimate; tokens and blocks add usage-based cost.
- G2 reviewers (via search summary, https://www.g2.com/products/clevertap) mention complexity and a steep learning curve for journeys/advanced segmentation - anecdotal.

---

## 6. Ideas worth copying

1. **RFM movement view**: show how customers migrate between RFM groups over time, not just a static score table; use it to define high-value, loyal, at-risk.
2. **Segment types** (past-behaviour vs live vs custom list) plus "did NOT do X" filters and a **global exclusion filter / user bucket** (holdout) concept.
3. **Segment as global dashboard filter**: apply one segment across every analytics screen.
4. **Predictive buckets High/Medium/Low** with top-rule explanations ("recency 2x, frequency 1x") and target-vs-control conversion per bucket; a simple RTO-risk and repeat-purchase propensity could copy this explainable rule display.
5. **Funnel + Flow + Cohort + Pivot + Stickiness** report set; cohort comparison by signup week.
6. **Abandonment segments** (Libas): product view / cart abandon / purchase history cohorts, minus low-engagement or unreachable users; birthday journey; unused-loyalty-points nudge; new-install activation journey. Libas reported (vendor) WhatsApp read rate up to 60%, abandoned-cart WhatsApp conversion about 15%, push CTR above 5%, in-app pop-up CTR up to 60% (https://clevertap.com/case-study/libas-drives-15-percent-engagement-personalized-engagement/). Good benchmark sanity numbers.
7. **Journey features**: conditional split, per-journey performance report, control groups, approval workflow before send, frequency caps and priority.
8. **Recommendation strategy names** (Trending, Best Sellers, Viewed, More Like These) as a ready list.
9. **Loyalty point state machine** (Promised, Active, Redeemed, Expired) and voucher fallback when codes run out.
10. **Anomaly detection and analytics alerts** on KPIs (docs nav) - cheap, high-value for a daily dashboard.
11. **Data-health stance**: usage dashboard with approaching-limit alerts; schema management page.
12. **Lenskart**: RFM-driven automated segmentation and online+offline data unification (third-party listing, https://www.casestudies.com/company/clevertap/case-study/how-lenskart-scaled-omnichannel-marketing-automation) - relevant to unified-profile design.
13. Case-study claim pattern worth emulating with real data: Tata CLiQ Luxury +159% revenue and +150% CTR; Lenskart 68% higher engagement and 75% more efficient campaigns; Faasos 7% faster conversion; Carousell +71% week-3 retention; Cleartrip 5x cross-sells (all vendor-claimed).

---

## 7. Pages visited (all via WebFetch/WebSearch; HTTP 404 where noted)

- https://clevertap.com/
- https://clevertap.com/pricing/
- https://clevertap.com/ecommerce/ (https://clevertap.com/industries/ecommerce/ = 404)
- https://clevertap.com/customer-data-and-analytics/
- https://clevertap.com/behavioral-analytics/user-profiles/
- https://clevertap.com/orchestration/
- https://clevertap.com/ai/
- https://clevertap.com/ai/cleverai-predictions/
- https://clevertap.com/ai/recommendations/
- https://clevertap.com/personalization/
- https://clevertap.com/product-overview/
- https://clevertap.com/experiment-optimization/
- https://clevertap.com/tesseractdb/
- https://clevertap.com/product-experiences/
- https://clevertap.com/promos-loyalty-points-rewards-platform/
- https://clevertap.com/omnichannel-engagement/push-notifications/
- https://clevertap.com/omnichannel-engagement/email-marketing-platform/
- https://clevertap.com/omnichannel-engagement/sms-marketing-platform/
- https://clevertap.com/omnichannel-engagement/whatsapp-business-api-solution/
- https://clevertap.com/omnichannel-engagement/in-app-messages/
- https://clevertap.com/omnichannel-engagement/web/
- https://clevertap.com/security/
- https://clevertap.com/partners/
- https://clevertap.com/customers/
- https://clevertap.com/case-study/libas-drives-15-percent-engagement-personalized-engagement/
- https://clevertap.com/blog/clevertap-vs-moengage/
- https://docs.clevertap.com/docs/getting-started
- https://docs.clevertap.com/docs/segmentation
- https://docs.clevertap.com/docs/shopify
- https://docs.clevertap.com/docs/rfm-analysis (404)
- WebSearch result pages only (not opened): G2 reviews, Lenskart/Tata CLiQ/Ajio/Snitch case-study listings, Shopflo help.

**Not visited**: RCS, Reminders, Mobile Channels, Scribe, IntelliNODE, RenderMax dedicated pages; other vertical pages; blog; webinars; individual Tata CLiQ/Lenskart/Ajio/Snitch PDFs; Trust Portal; docs for RFM details, Journeys, Predictions config, Magento. Confirmed-by-search-only: Magento docs page exists; Ajio and Snitch case-study PDFs exist (Indian D2C relevant, worth a follow-up).
