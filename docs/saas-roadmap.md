# D2C Growth: full product plan

Decision (2026-11-26): a SaaS for other D2C brands, running locally during build. Benchmark: Triple Whale's feature groups (Measurement, Data Platform, Data Enrichment, Reporting) plus Google Analytics (GA4) and Microsoft Clarity. Sizes: S = under a day, M = a few days, L = a week or more. "You" = the owner (credentials, accounts, decisions).

## 0. Today
| Area | Status |
|---|---|
| Dashboards: sales, ads, profit, ops, payments, stock, cohorts, Monthly P&L, RTO risk, All brands | Built |
| Roles per brand, two-step sign-in, lockout, audit log, verified backups | Built |
| Customer export and erasure (`npm run privacy`), API rate limit | Built |
| Ask: AI questions over the brand's figures (Claude API, read-only tools) | Built, needs `ANTHROPIC_API_KEY` |
| Connection cards: Shopify, Meta, Google Ads, GA4, Clarity, PayU, Prozo, GoKwik | Cards built. Live reading: Shopify real, Meta test double only, the rest keys-only |

## 1. Foundations (do first, everything depends on them)
| # | Item | Size | Needs from you | Done when |
|---|---|---|---|---|
| 1.1 | Sign back in (reset admin password) | S | Run `npm run db:set-password` | You can open the app |
| 1.2 | Anthropic API key for Ask | S | Key from console.anthropic.com into `.env` | A real question returns an answer with its lookups shown |
| 1.3 | Run CI on a remote | S | A GitHub repo | Workflow green on a push |
| 1.4 | Hosting: TLS, always-on worker, off-machine encrypted backups, error tracking | M | Cloud account, domain, region choice | App reachable over HTTPS, a restore from the off-machine backup tested |
| 1.5 | Database-level tenant isolation (row-level security) and a full read of the 61 raw queries | M | none | A test proves a brand cannot read another's rows even with a bad query |

## 2. Data connections (live readers)
| # | Item | Size | Needs from you | Done when |
|---|---|---|---|---|
| 2.1 | Meta Ads on a real account | S | App, `ads_read` token, ad account number per brand | Card shows Working, spend matches Ads Manager |
| 2.2 | Shopify for Brand A, `read_all_orders` for both | S | Custom-app client ID and secret | Orders older than 60 days load; Brand A parcels link to orders |
| 2.3 | GA4 reader (Data API: sessions, users, channels, purchases by day) | M | Service account JSON, property ID per brand | Sessions and GA4 revenue appear next to Shopify revenue |
| 2.4 | Microsoft Clarity reader (daily pull, history kept) | M | Project ID and export token per brand | Rage clicks, dead clicks and scroll depth by page, with history |
| 2.5 | Google Ads reader | M | Google Cloud project access (may need approval), OAuth client, refresh token, customer ID | Spend matches Google Ads; file import no longer needed |
| 2.6 | Prozo, PayU, GoKwik API readers | M each | API documentation and credentials (email draft already written) | Parcels, payouts and COD data arrive without uploads |
| 2.7 | Shopify webhooks (orders, refunds, uninstall, privacy) with signature checks | M | Public HTTPS address (needs 1.4) | Order appears within a minute of being placed |

## 3. Measurement (our version of Compass, Attribution, MMM, Pixel)
| # | Item | Size | Needs from you | Done when |
|---|---|---|---|---|
| 3.1 | First-party pixel (Shopify Web Pixel) and event endpoint with consent | L | Public HTTPS (1.4), privacy policy (6.1) | Page views, add to cart and purchase events stored per brand with a consent flag |
| 3.2 | Server-side events to Meta (Conversions API) and Google, hashed identifiers, event IDs | M | Pixel IDs and CAPI tokens | Events match with no double counting (same event ID) |
| 3.3 | Attribution: first click, last click, then position-based; lookback windows; compare with platform claims | L | none | Each order has a source; totals tie to Shopify revenue |
| 3.4 | Landing-page and creative analytics (Clarity + ad-level Meta) | M | Ad-level Meta data (2.1) | Best and worst ads and pages ranked with spend and result |
| 3.5 | Incrementality: holdout and geo-lift tests | L | Budget and a market to test | A test run end to end with a stated result |
| 3.6 | Marketing mix modelling | L | At least 12 months of spend and sales | Model with back-test accuracy shown |

## 4. Data platform and BI
| # | Item | Size | Done when |
|---|---|---|---|
| 4.1 | Warehouse-style analytics store (read replica or columnar copy) for heavy queries | M | Reports on a year of data return in seconds |
| 4.2 | Saved reports and a dashboard builder (pick metric, split, period, chart) | L | A user builds and shares a view with no code |
| 4.3 | Safe SQL editor (read-only, brand-scoped views, time limit) | M | A query cannot see another brand or write |
| 4.4 | Scheduled report emails | M | A weekly report arrives on time |
| 4.5 | Customer segments and custom metrics | M | A segment feeds a report and an audience export |

## 5. Activation and AI
| # | Item | Size | Needs from you | Done when |
|---|---|---|---|---|
| 5.1 | Ask, next level: profit, returns, customers, GA4 and Clarity tools; saved and scheduled questions | M | 1.2 | Answers cite figures; wrong or missing data is said, not guessed |
| 5.2 | Evaluation set for Ask (50 questions with known answers) | S | none | Pass rate tracked on every change |
| 5.3 | Recommendations with a record of what happened next | M | none | Each recommendation shows its result a week later |
| 5.4 | Push first-party audiences and signals to ad platforms | M | 3.2 | Audience syncs, with consent respected |
| 5.5 | Creative variations from winning ads | M | Brand assets | Variants generated for approval, never auto-published |
| 5.6 | AI search visibility tracking (how the brand appears in AI answers) | M | Chosen data source | Weekly mentions and sentiment per brand |
| 5.7 | Paid-media actions (pause, budget) | L | Approval rules, spend caps | Every action needs approval, is capped, is logged and can be undone |
| 5.8 | Landing pages and interactive assets | L | none | Later; lowest priority |

## 6. Privacy and compliance (needed before real customers)
| # | Item | Size | Needs from you |
|---|---|---|---|
| 6.1 | Privacy policy, terms, data processing agreement | S | Lawyer review |
| 6.2 | Consent capture and cookie notice for the pixel | M | 6.1 |
| 6.3 | Retention rules (delete uploaded files after load, expire personal data) and an erasure screen | M | Retention periods you choose |
| 6.4 | Breach detection and notification procedure | S | Named contact |
| 6.5 | Platform terms review (Shopify protected data, Meta, Google, Microsoft Clarity) | S | Lawyer |
| 6.6 | Security review and external penetration test | M | Budget |

## 7. Business operations
| # | Item | Size | Needs from you | Done when |
|---|---|---|---|---|
| 7.1 | Self-serve sign-up and brand creation, agency accounts above brands | M | none | A new customer is live without you |
| 7.2 | OAuth install flows (Shopify, Meta, Google) instead of pasted keys | L | Approved platform apps | One-click connect |
| 7.3 | INR plans, trials, usage metering, subscription billing, GST invoices | L | Payment gateway account, GST details, prices | A trial converts to a paid plan with a valid invoice |
| 7.4 | Platform admin, support tools, status page | M | none | Support can see a customer's setup without their data |

## Order
Foundations (1) then data connections (2) then compliance basics (6.1 to 6.4) in parallel, then measurement (3.1 to 3.3), then BI (4), then Ask next level and activation (5), then business operations (7). Measurement and billing cannot start until hosting exists. MMM and incrementality wait for 12 months of clean data. Paid-media actions are last and stay read-only until approvals, caps and audit exist.

## Decisions still needed from you
1. Price and plans. 2. Hosting region and provider. 3. Whether to list as a public Shopify app (adds webhook and privacy requirements). 4. Which brands or customers go first.

## What I need from you right now (in order)
1. Sign in (`npm run db:set-password`). 2. Anthropic API key in `.env`. 3. Meta token and ad account numbers. 4. GA4 service account and property IDs. 5. Clarity project IDs and tokens. 6. Brand A's Shopify app keys. 7. The Prozo, PayU and GoKwik details (send the email draft).
