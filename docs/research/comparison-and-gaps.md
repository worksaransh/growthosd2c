# Seven competitors against this dashboard: comparison and what is missing

Date: 14 Dec 2026. Sources: one report per competitor in this folder (each cites page URLs) and [our-dashboard-inventory.md](our-dashboard-inventory.md).

**Read this first.** Every competitor fact below is what the vendor says on its public pages (tagged vendor-claimed in the reports); nothing was tried inside a live account, and apps behind a login were not seen. The agents mostly read pages with a text fetcher (summaries of the pages), not by clicking through in Chrome, so quote exact numbers only after re-checking the live page. A blank in a column means "not found on public pages", not "confirmed absent".

Key: **Y** has it · **P** partial / limited · **-** not found · **Ours: Y/P/-** is this dashboard.

## 1. Who each one is

| | Target | Currency / market | Price (public) | Basis |
|---|---|---|---|---|
| **Triple Whale** | Shopify-first DTC, "agentic marketing platform"; 65K+ brands claimed | Store currency via OANDA; no INR handling | Free, Foundation, Automate, Enterprise; no official dollar amounts. Third parties: about $219/mo (<$250K GMV) up to $1,129 (about $5-7.5M GMV); Automate from about $749 | Annual GMV |
| **Polar Analytics** | Shopify/DTC and agencies, AI data platform on Snowflake | USD/EUR; no India | No numbers shown. Elsewhere about $300 to $750/mo; incrementality $5k per test | GMV |
| **Northbeam** | Paid-media-heavy DTC, US; says weak fit under $50-100K/mo ad spend | USD; other currency by support ticket | Starter $1,500/mo, Professional $3,500/mo, Growth and Enterprise custom | Ad spend |
| **ThoughtMetric** | Lightweight attribution, Shopify and others, US/West | USD | $99/mo (50k pageviews) up to $1,500 (3M); every feature on every plan | Pageviews |
| **BooleanMaths** | Indian Shopify D2C; closest rival | USD on pricing page (older INR on Shopify) | Startup $99 (3,000 orders), Pro $249, Business $499; add-ons +$39 to +$159 | Orders |
| **CleverTap** | Customer engagement and retention (India-founded), 2000+ brands claimed | Global | Core public (list Rs 8,000, promo Rs 2,000/mo); Pro and Ultimate demo only | MAU |
| **TeleCRM** | Indian tele-calling sales CRM (no ecommerce page) | INR and USD | Rs 799 to 1,099 per user per month; WhatsApp API setup Rs 1,999 | Per user |
| **This dashboard** | One Indian D2C owner, two brands; runs on own computer | INR, India time | Not sold; no billing | n/a |

## 2. Feature matrix

| Capability | Triple Whale | Polar | Northbeam | Thought-Metric | Boolean-Maths | Clever-Tap | Tele-CRM | **Ours** |
|---|---|---|---|---|---|---|---|---|
| Revenue, orders, customer KPIs | Y | Y | Y | Y | Y | P | - | **Y** |
| Own tracking pixel / server-side events | Y | Y | Y | Y | Y (CAPI) | Y (SDK) | - | **-** |
| Multi-touch attribution models | Y | Y (8-10 claimed) | Y (7+) | Y (5) | Y (first, last, linear, custom) | - | - | **P** (first/last visit from Shopify, platform vs actual) |
| Post-purchase survey attribution | Y (Total Impact) | - | - | Y | Y | - | - | **-** |
| Media-mix modelling / incrementality | Y (Compass) | Y (geo-lift, paid) | Y (MMM+, add-on) | - | Y (MMM) | - | - | **-** |
| Ad-platform spend, ROAS, CAC, MER | Y | Y | Y | Y | Y | - | - | **Y** (Meta, Google by file/API) |
| New-customer CAC / nROAS | Y | Y | Y | Y | Y | - | - | **Y** |
| Creative / ad-level analytics | Y | P (beta) | Y | Y | Y (AI tags, verdicts) | - | - | **-** |
| Conversion API / send data back to ad platforms | Y | Y | Y (Apex) | Y | Y (discounts risky COD) | P | P (leads to Meta) | **-** |
| COGS and contribution margin | Y | Y | P (benchmarks) | - | Y (CM1-3) | - | - | **Y** |
| Full P&L, monthly plan vs actual | P | P | - | - | P | - | - | **Y** |
| Cohorts, LTV, retention | Y | Y | Y (LTV) | Y (LTV) | Y | Y | - | **Y** |
| RFM, predictive scores, segments | P | P | - | - | Y (audiences) | Y | - | **-** |
| Inventory, stockout forecast | - | Y | - | - | Y (stockout alerts) | - | - | **Y** |
| Goals / targets pro-rated by day | P | Y | P | Y | - | - | Y | **P** (monthly plan only) |
| Alerts | Y | Y (ML anomaly) | stub | - | Y (backtested, email) | Y | Y | **P** (thresholds; check delivery channels) |
| AI assistant | Y (Moby) | Y (Ask, Operator) | Y | Y (Brainiac) | Y (Pi) | Y | Y (claimed) | **P** (Ask built, key not set) |
| MCP for Claude / ChatGPT | Y | Y | Y | Y | Y | - | Y | **-** |
| Warehouse / API / export | Y | Y | Y | Y (read API) | Y | Y | Y | **P** (Excel reports; no public API) |
| Scheduled email / Slack reports | Y | Y | P | Y | P | Y | Y | **-** |
| Mobile app | Y | - | Y (iOS) | - | - | Y | Y | **P** (PWA) |
| Multi-brand / multi-store, roles, 2FA | Y | Y | Y | Y | Y | Y | Y | **Y** |
| Audit log | - | - | - | - | - | - | - | **Y** |
| **India: COD vs prepaid views** | - | - | - | - | Y | - | - | **Y** |
| **India: RTO / NDR** | - | - | - | - | Y (RTO root cause) | - | - | **Y** |
| **India: order-level RTO risk score** | - | - | - | - | P (blog only) | - | - | **Y** (back-tested) |
| **India: courier and warehouse comparison, delivery promise** | - | - | - | - | P (couriers integrated) | - | - | **Y** |
| **India: COD cash ageing, settlements, gateway fees** | - | - | - | - | - | - | - | **Y** |
| **India: GoKwik / PayU / Prozo data** | - | - | - | - | P (cart-token recovery for GoKwik; no PayU/Prozo) | P | - | **Y** |
| Delivered ROAS (in-transit estimated) | - | - | - | - | Y | - | - | **-** |
| Reconciliation (orders vs payments vs parcels) | - | - | - | - | - | - | - | **Y** |
| Imports with preview and rollback; data-quality | - | - | - | - | - | - | P (CSV map) | **Y** |
| Duplicate-order detection | - | - | - | - | - | - | - | **Y** |
| Abandoned-cart analytics | P (via Klaviyo) | P | - | - | P | Y | - | **Y** |
| Abandoned-cart call list with outcomes, auto-drop on order | - | - | - | - | - | - | P (generic leads) | **Y** |
| COD confirm-before-ship call list by risk | - | - | - | - | P (WhatsApp via partners) | - | - | **Y** |
| Calling-hours guard, do-not-call | - | - | - | - | - | P (caller ID) | P | **Y** |
| Click-to-call / dialer / recording | - | - | - | - | - | P (call masking) | Y | **P** (tel: link only) |
| WhatsApp / SMS / email sending | P | - | - | P | P (partners) | Y | Y | **-** |
| Journeys / automation builder | P | - | - | - | P (WhatsApp journeys) | Y | Y | **-** |
| Call reports: hourly connect rate, leaderboard, per-agent follow-ups | - | - | - | - | - | - | Y | **-** |
| Lead assignment / round-robin | - | - | - | - | - | - | P | **-** |

## 3. What is NOT in this dashboard (the gap list), ranked

**A. Things most rivals have that we do not (credibility gaps for a "growth" product)**
1. Own pixel / server-side tracking and a conversion-API feed back to Meta and Google. Biggest gap; attribution quality depends on it.
2. Real multi-touch attribution and an order-level "touchpoints for this order" view.
3. Creative and ad-level analytics (which ad or creative wins, fatigue).
4. Live connections: Meta, GA4 and Google Ads still wait on approvals or files.
5. Scheduled reports by email or Slack; alerts delivered outside the app.
6. A public read API / MCP so Claude or ChatGPT can query the data.
7. Segments, RFM and predictive scores.
8. Post-purchase "how did you hear about us" survey.

**B. India edges rivals only half have (BooleanMaths is the one to watch)**
9. **Delivered ROAS / effective CPA**: ROAS after RTO and cancellations, with in-transit orders estimated. We have the shipment data to do this; it is the single most copied-worthy BooleanMaths idea.
10. RTO traced back to campaign and ad (we split RTO by courier, pincode, state, not by campaign).
11. Cancelled and RTO orders excluded from attributed revenue everywhere.
12. Sending a COD-risk signal to Meta so it stops optimising for likely-RTO buyers.
13. Marketplace and quick-commerce (Amazon, Flipkart, Blinkit, Zepto): ours is Shopify-D2C only.

**C. Calling / CRM gaps (against TeleCRM)**
14. Click-to-call and call recording (TeleCRM uses the agent's own SIM; cloud telephony like Exotel for web).
15. "Call later" notification and a today's-priorities list; hourly connect-rate report; per-agent leaderboard and follow-up counts.
16. Per-caller assignment and round-robin; targets.
17. One-tap WhatsApp template after a no-answer; WhatsApp/SMS sending at all.
18. Cart-value tiers (call big carts, message small ones).
19. Do-not-call across both lists (COD list does not yet see a cart-list DNC).

**D. Retention gaps (against CleverTap)**
20. Journeys/automation (abandon, repeat-purchase, win-back), RFM movement, control-group comparison.

**E. Product and business**
21. Billing, self-serve signup, hosted service, SOC 2 (rivals mostly have hosted plus 2FA; several claim SOC 2).
22. Benchmarks against other brands, KPI templates, public sample demo (Polar and Triple Whale use these to sell).

## 4. Where we are ahead (verified in our code, not in rivals' public pages)
COD cash ageing, settlement and gateway-fee view; GoKwik, PayU and Prozo data; reconciliation across orders, payments and parcels; import preview with rollback and data-quality page; duplicate-order detection; back-tested RTO risk score; delivery promise by courier and zone; abandoned-cart call list that drops people who order; COD confirmation list; calling-hours guard and do-not-call; audit log; runs locally so data stays with you.

## 5. Suggested build order (value for an Indian D2C owner, effort in brackets)
1. **Delivered ROAS and RTO-adjusted attribution** (small; data already here)
2. **Scheduled email reports + alert delivery** (small to medium)
3. **Calling upgrades**: per-caller assignment, hourly connect-rate and leaderboard, call-later notifications, cart-value tiers (medium)
4. **Click-to-call through a cloud-telephony provider** (medium; needs their account)
5. **RTO and COD risk by campaign / ad** (medium)
6. **Meta Conversions API from our own server** (large; needs Meta access)
7. **Read-only MCP / API** (medium)
8. Creative analytics, post-purchase survey, journeys (large)

## 6. Cautions
- Rival numbers conflict on their own sites (brand counts, integration counts, trial length, attribution model counts). Treat as marketing.
- "Not found" is not "does not exist": app interiors are behind logins.
- Do not publish this comparison with claims like "only" or "first" without re-checking the live pages.
