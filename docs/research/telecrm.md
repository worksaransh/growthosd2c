# TeleCRM (telecrm.in) - feature inventory

Research date: 2026-12-14. Read-only: public pages only, no sign-up, forms, demos or downloads.
Method note: Chrome tools were not used. Pages were read via WebFetch (HTML converted to text, summarised by a small model) and WebSearch. Treat details as "as published on the page", with possible summarisation error. Tags: **[V]** = vendor marketing claim (all feature/outcome claims are vendor-published; nothing here was tested in the product). **[D]** = from technical docs (docs.telecrm.in / help centre), more concrete but still vendor-published. Nothing was verified by using the product.

## 1. What it is, target customer, currency

- Indian sales/tele-calling CRM by Flamon Cloudtech Pvt. Ltd., Sanpada, Navi Mumbai (https://telecrm.in/contact). Tagline: "Trusted by Indian sales teams who sell to Indian customers"; headline "Build efficient sales system for your team" (https://telecrm.in/) [V].
- Positioning: lead management + phone calls + WhatsApp on one platform; "India's number 1 WhatsApp-based mobile CRM" (https://telecrm.in/mobile-crm) [V]. Android-centred call sync (SIM based, see 2.2).
- Target customers (industry pages in sitemap, https://telecrm.in/sitemap.xml): real estate, financial services, loan/DSA, debt collection, automobile, education, travel, healthcare, manufacturing, B2B, call centres, enterprise, startups. **There is no ecommerce / D2C industry page.**
- Pricing is in INR and USD, per user (https://telecrm.in/pricing).
- Social proof [V]: testimonials (RASA Group conversion 7% to 16%; Ramway Foods manual tracking down 90%; Power Play audits 100% of calls; Tractor World/Mahindra 25% of sales via telecrm) (https://telecrm.in/). WhatsApp demo page claims 4.9 stars from 300 companies and logos incl. Axis Bank, Hyundai, MakeMyTrip, OlaMoney, Allen (https://telecrm.in/whatsapp-cloud-api-automation-demo). Enterprise page claims Byju's, Domino's, Mercedes, Tech Mahindra, Hyundai (https://telecrm.in/enterprise-crm) [V, unverified].

## 2. Feature list by area

### 2.1 Lead capture / import
- Excel/CSV upload, any format, column mapping UI, "no row limit"; can import exports from other CRMs/dialers incl. talk time, call status, callback reminders, recordings (https://telecrm.in/features, https://telecrm.in/pricing, https://telecrm.in/crm-with-dialer) [V].
- Auto capture from Facebook/Instagram lead ads (real time, no manual download), Google Ads, website, Tawk, Justdial, Sulekha, IndiaMART, TradeIndia, 99acres, MagicBricks, Housing.com, Shiksha, WordPress, Google Sheets, Google Forms, Zoom, Calendly, Razorpay, WhatsApp chat widget (https://telecrm.in/integrations, https://telecrm.in/pricing, https://telecrm.in/b2b-crm-software). Claim varies between "15+", "16 portals", "20+" platforms [V].
- Any WhatsApp chat converts to a lead in one click via Chrome extension (https://telecrm.in/whatsapp-crm). Incoming calls auto-captured as leads; missed calls can be reassigned as cold leads for separate campaigns (https://telecrm.in/call-tracking-recording-crm-software).
- Website visit tracking logged against lead (https://telecrm.in/b2b-crm-software) [V].
- Custom API integration to create/update leads and log activity [D] (see 2.12).
- Duplicates: one-click duplicate lead removal (https://telecrm.in/case-study-xworks); auto duplicate removal in Facebook flow (https://telecrm.in/facebook-crm). Blog on dedup: https://telecrm.in/blog/lead-deduplication/ (title only). Lead-matching key in API = unique field, default `phone`; existing lead is updated, else created [D].
- API token "Lead Recapture" setting for repeat leads: Never / Once a Day / Once an Hour / Always (https://lms.telecrm.in/telecrm/generating-api-keys-co25ch11tp1) [D]. Useful dedup concept.

### 2.2 Assignment / distribution
- Automatic lead distribution "by source, lead quality, demographics" with predefined logic; assignee notified in app and WhatsApp (https://telecrm.in/lead-management-system, https://telecrm.in/crm-for-startups, https://telecrm.in/facebook-crm) [V].
- Conditional distribution (help centre "Condition lead Distribution") and workflow-based transfer between departments (https://lms.telecrm.in/telecrm/generating-api-keys-co25ch11tp1 sidebar; https://telecrm.in/features).
- Mahindra case: assigned to nearest location/dealer (https://telecrm.in/case-study-mahindra) [V].
- Round-robin: NOT mentioned on lead-management page (explicitly absent). Bulk distribution by rules appears on debt-collection page.

### 2.3 Dialer / click-to-call
- 1-click dialer: "tells agents who to call next", sequential/auto-dial through a lead list (https://telecrm.in/features, https://telecrm.in/enterprise-crm, https://telecrm.in/debt-collection-software). Not a true predictive/power dialer; the term "power dialer" appears only for a competitor (https://telecrm.in/call-center-crm).
- Click-to-call from web app: web click rings the agent's mobile phone (https://telecrm.in/call-management-software). Click-to-call from WhatsApp Web (https://telecrm.in/whatsapp-crm).
- SIM-based dialer: calls go from the agent's own SIM/number; page says this reduces call drops (https://telecrm.in/debt-collection-software). Pricing FAQ says "personal SIM" calls are not recorded.
- Calling lists/campaigns: filtered lists by lead condition, separate list per source, separate cold/hot/fresh campaigns (https://telecrm.in/crm-with-dialer, https://telecrm.in/call-center-crm).
- Cloud-telephony/IVR integrations: Maqsam, Mcube, CallerDesk, Knowlarity (https://telecrm.in/integrations, https://telecrm.in/call-center-crm) for routing/ACD.
- "Calling game" competitive mode referenced in a case study (https://telecrm.in/case-study-xworks).

### 2.4 Call recording / tracking / analytics
- Logs incoming, outgoing, missed and non-connected calls automatically (https://telecrm.in/call-tracking-recording-crm-software).
- Recording is phone-side (Android): grant auto-recording permission, set SIM to "Work", choose recording folder, disable Wi-Fi calling/Truecaller default. SIM modes: Personal (syncs only lead calls), Work (syncs all), Block. Recordings stored in app (viewable from All Leads by admins/callers) and on phone. Works on Android phones with built-in call recording (same URL) [V; setup steps are concrete].
- Call notes per call; recordings usable for coaching.
- AI: "Call IQ" analyses recordings for sentiment, objections, missed SOP steps (https://telecrm.in/blog/aicrm/) [V].

### 2.5 Call outcomes / dispositions
- **No disposition list is published** on dialer, features, call-center or debt pages (explicitly confirmed absent). Only "call status", "call outcomes" (loosely) and statuses.
- Blog gives example statuses: "Called, busy, call back later" as lead status vs pipeline stages "Meeting done, quote sent, final discussion" (https://telecrm.in/blog/lead-stages/). Statuses/stages are customisable. Implied model: status = latest activity; stage = pipeline.
- Custom actions (typed `ACTION_xxxx` with custom fields, e.g. note) and payment actions exist on a lead's timeline [D] (https://docs.telecrm.in/). Help centre: "Custom Actions" and "Sales Form" sections (https://lms.telecrm.in/telecrm/generating-api-keys-co25ch11tp1).

### 2.6 Follow-ups / reminders
- "Call later" button on a lead; pick date/time; notification when due; nearest-first list under My Activities > Upcoming (https://telecrm.in/auto-followup-call-reminder-crm-app).
- Reminders also delivered on WhatsApp; missed follow-ups tracked; reports show follow-ups scheduled/taken/missed per agent (https://telecrm.in/features, https://telecrm.in/mobile-crm).
- Push notifications open the related lead directly (https://telecrm.in/features).
- "Today's priorities" view of leads/calls/follow-ups (https://telecrm.in/mobile-crm).
- Scheduled messages / schedule automation (help centre "Schedule Automation").

### 2.7 Pipeline / stages / fields
- Customisable pipelines (funnels), custom statuses, stage segmentation (https://telecrm.in/lead-management-system, https://telecrm.in/features).
- Custom lead fields (assignee, expected closure date, lead type, onboarding date, etc.); field API names exposed [D].
- Lead scoring (post-first-call), labels/tags, filters, bulk edit (https://telecrm.in/crm-with-dialer, https://telecrm.in/features).
- Single interaction timeline per lead (calls, recordings, WhatsApp, purchases) (https://telecrm.in/call-tracking-recording-crm-software).
- Payment creation: opportunities with pending payments, revenue forecast, completed-payment tracking; proforma/invoice mgmt, payment links via gateway (https://telecrm.in/features, https://telecrm.in/crm-for-startups).
- Export unclosed leads to Facebook for retargeting, bring back to CRM (https://telecrm.in/facebook-crm).

### 2.8 WhatsApp / SMS / email
- 1-click WhatsApp (no number saving), 1-click SMS/Email from saved templates (https://telecrm.in/features).
- Chat Sync (paid add-on): Chrome extension syncs team WhatsApp Web chats into CRM, keyword filtering (https://telecrm.in/whatsapp-crm, https://telecrm.in/pricing).
- Official WhatsApp Cloud API: buttons, chatbots, forms (WhatsApp Flows), catalogs/payments, drip sequences, bulk broadcast with replies captured and routed; Meta conversation charges paid to Meta (https://telecrm.in/whatsapp-crm, https://telecrm.in/pricing). Demo page: 1,000 free conversations/month, setup in 24h, assigned account manager [V] (https://telecrm.in/whatsapp-cloud-api-automation-demo).
- WhatsApp notifications to staff: new lead, follow-up due, pending/failed payments (https://telecrm.in/features).
- Auto welcome message to new leads on capture.
- Post-call WhatsApp template so lead gets info even when call not connected (https://telecrm.in/case-study-stage).

### 2.9 Automation / workflows
- Triggers & workflows: event -> condition -> action (enrich fields, transfer lead, send WhatsApp, API template). Help centre sections: Events and Actions, Conditions, Chatbot, WhatsApp Drip Sequence, Condition Lead Distribution, API Templates [D].
- Post-call messages (including missed calls), greeting on website visit, renewal reminders, birthday wishes, drip.
- Pricing: up to 10,000 free automations/month; additional charged (https://telecrm.in/pricing).

### 2.10 Reports / targets / leaderboards
- Hour-by-hour (best response hours, missed leads), daily per-agent (calls, sales, call time), leaderboard (real time, by period; first/last call time), sales (hourly/daily/monthly, deal drill-down), agents report (calls, WhatsApp, follow-ups scheduled/taken/missed, pipeline), custom report builder, exportable (https://telecrm.in/features, https://telecrm.in/case-study-xworks).
- Funnel by stage/status for WhatsApp leads (https://telecrm.in/whatsapp-crm).
- Targets: managers "set benchmarks" and measure against targets; page details thin (https://telecrm.in/sales-management-software).

### 2.11 Team / roles / permissions
- Role-based access, "who can view, edit, or act on specific leads, and which reports and filters" (https://telecrm.in/mobile-crm, https://telecrm.in/facebook-crm) [V]. Role names on page: Agents, Managers, Owners (https://telecrm.in/sales-management-software). No granular permission matrix published.
- Task assignment, shared notes (https://telecrm.in/enterprise-crm).
- Security/compliance page: none found (SSO, SOC2, data residency not published on pages read). Enterprise page explicitly silent.

### 2.12 Mobile app, API, webhooks, integrations, AI
- Mobile: Android and iOS stated on startups page (https://telecrm.in/crm-for-startups); mobile page itself says only generically. Dialer, recording, reminders, lead mgmt, manager tracking, task assignment, access control from phone (https://telecrm.in/mobile-crm).
- Integrations (https://telecrm.in/integrations, list truncated by "Show More"): Facebook, 99acres, Housing, MagicBricks, JustDial, IndiaMART, TradeIndia, Sulekha, Shiksha, WordPress, Website/API, **Shopify** (page: tracks new orders and customer info for follow-ups), **WooCommerce** (page: auto-imports order details), Embedded Apps, Google Sheets, Google Meet, Razorpay, CallerDesk, Maqsam, Knowlarity, Mcube, WhatsApp, WhatsApp Cloud API, WhatsApp Chat Widget. Mechanism not stated; blog says Shopify/WooCommerce/Razorpay supported and Pabbly Connect/Zapier-style middleware for others (https://telecrm.in/blog/crm-e-commerce-integration/). No detail on abandoned cart or COD.
- API [D] (https://docs.telecrm.in/, https://docs.telecrm.in/sync-api/overview): Async API (fire-and-forget lead create/update, `POST https://next-api.telecrm.in/enterprise/{enterpriseId}/autoupdatelead`, 18,000 req/hour, Bearer token, max 3 tokens, body `fields` + optional `actions`). Sync API (base `https://next.telecrm.in/autoupdate/v2`; leads: create/get/update/search; actions: custom + payment create/read/update/timeline search; per-token cap 3; OpenAPI at docs.telecrm.in/openapi/sync.yaml; costlier, lower limits). Webhooks: help centre has "Create and Configure Webhook" (outbound webhook details not read; Cloud API webhook URL is for Meta).
- AI [V] (https://telecrm.in/blog/aicrm/): Call IQ (call analysis), Lead IQ (journey review, next script/message), telecrm MCP (read-only natural-language access to CRM data), telecrm apps (custom apps e.g. quotation generators). No pricing/plan availability stated.
- Support: Zoom onboarding/training, dedicated WhatsApp support group, chat 9-5 (https://telecrm.in/features). Partnership/affiliate programme exists (https://telecrm.in/partnership-program).

## 3. Pricing (https://telecrm.in/pricing) - single tier "Core CRM", per user
| Billing | INR | USD |
|---|---|---|
| Quarterly | Rs 1,099/user/month | $29/user/month |
| Annual | Rs 799/user/month ("Save 27%") | $19/user/month (labelled "Save 30%"; arithmetic is ~34.5%) |

Included: Excel upload, 1-click dialer and recording, follow-ups, reports and leaderboard, automations (10,000 free/month, extra charged), lead capture from 15+ platforms, push notifications, custom APIs. FAQ: unlimited contacts, SMS/WhatsApp/Email from phone.
Add-ons: Chat Sync Rs 200 / $15 per user/month; WhatsApp API setup Rs 1,999 / $19 one-time (Meta charges extra); extra consultation Rs 999 / $19 per hour (workflow/chatbot build, custom-API integrations).
Refund: full refund within 15 days (quarterly/annual) conditional on feedback call; pro-rata possible if promised features not delivered. Free trial / free demo referenced on mobile page; no trial length. Enterprise page also says "from Rs 799/user/month" (https://telecrm.in/enterprise-crm).

## 4. What it does NOT do for ecommerce (as published)
- No ecommerce/D2C industry page, case study or use-case. Startup and B2B pages never mention ecommerce.
- Shopify/WooCommerce are one-line integrations. No published support for abandoned checkout/cart import, cart value/products on lead, COD order confirmation, order status, RTO/NDR, shipping/courier, returns. COD not mentioned anywhere on blog post about ecommerce CRM (abandoned cart is generic advice only).
- No profit/margin, ad-spend/ROAS/attribution analytics (only lead source reports and Meta lead capture).
- Call recording is Android SIM-based; no cloud dialer with predictive/auto-dial queue, no published dispositions, no DND/calling-hours rule, no TRAI/consent features noted.
- No published security/compliance documentation.

## 5. Ideas worth copying for a cart-recovery / COD call list
1. "Today's priorities" + nearest-first "Upcoming" callback list; one-tap "call later" with date/time; due notification.
2. Lead recapture rules (Never/Once a day/Once an hour/Always) for repeat cart events from same phone: decide dedupe vs re-queue per phone.
3. Phone as unique key with upsert (create if absent, else update) and typed timeline actions (note, payment) on a lead.
4. Status (latest activity: called/busy/call back later) separate from pipeline stage - keep disposition and stage distinct.
5. Post-call 1-click WhatsApp template (esp. when not connected) and auto welcome message on capture.
6. Missed/incoming calls auto-become leads; cold/hot/fresh separate calling campaigns per source - map to "cart value tiers" and "COD vs prepaid".
7. Hour-by-hour report (which hours connect best) and per-agent follow-ups scheduled/taken/missed - cheap, high-value for a small calling team.
8. Leaderboard / "calling game" for caller motivation.
9. Staff WhatsApp alert for new lead / failed payment.
10. Export unconverted leads to Meta for retargeting, re-import converted.
11. Bulk edit and duplicate removal tools.
12. Gaps to beat them on: real COD confirm disposition set, RTO risk score, cart contents/value on the call card, order status sync, calling-hours/DND guard.

## 6. Pages visited (all via WebFetch/WebSearch; none logged in)
https://telecrm.in/ ; /pricing ; /sitemap.xml ; /features ; /crm-with-dialer ; /call-tracking-recording-crm-software ; /lead-management-system ; /whatsapp-crm ; /integrations ; /auto-followup-call-reminder-crm-app ; /mobile-crm ; /sales-management-software ; /call-management-software ; /facebook-crm ; /case-studies ; /case-study-mahindra ; /case-study-stage ; /case-study-xworks ; /call-center-crm ; /debt-collection-software ; /whatsapp-cloud-api-automation-demo ; /enterprise-crm ; /crm-for-startups ; /b2b-crm-software ; /partnership-program (only first 100k chars, no terms found) ; /contact ; /blog/ ; /blog/crm-e-commerce-integration/ ; /blog/lead-stages/ ; /blog/aicrm/ ; https://docs.telecrm.in/ ; https://lms.telecrm.in/telecrm/generating-api-keys-co25ch11tp1 (help centre) ; search results for docs.telecrm.in/sync-api/overview.
Not fetched (same template family, assumed redundant): real-estate-crm, financial-services-crm, automobile-crm, crm-for-education, travel-crm, manufacturing-crm, healthcare-crm, loan-dsa-crm-software, case-study-leap-geebee, case-study-tutor-101. /demo-form deliberately skipped (form). /onboarding redirects to lms.telecrm.in (help centre root returned only a title). Help centre article bodies (dispositions, roles, webhooks) not read; outbound webhook payload unknown. No Chrome tooling used.
Inconsistencies on vendor pages: integration count (15+/16/20+), Mahindra metrics (20-25% vs 5-10% digital lead lift), USD discount 30% vs 34.5%, "pro plan" vs "Core CRM".
