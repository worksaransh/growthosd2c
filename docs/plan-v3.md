# Plan v3: closing the gap with the competitors and with your own workbooks

Written 2026-11-17. It lists everything still pending or missing, in the order to build it, from three inputs: your Parker and Crayola P&L workbooks, the competitors (Triple Whale, Madgicx, Hyros, and the wider field), and what the project holds today. Nothing here is built yet unless it says so. The earlier plan ([plan-v2.md](./plan-v2.md)) and the status table ([roadmap.md](./roadmap.md)) stay as they are.

Sizes: **S** = under a day, **M** = a few days, **L** = a week or more. They are rough.

## What the research found (and how sure it is)

| Finding | Source quality |
|---|---|
| GoKwik has an RTO prediction API: `POST v2/rto/predict`, a token made from an app ID and app secret, takes order and customer-history fields, returns a risk flag and a reason | GoKwik's own PDF ([rto-predict-api.pdf](https://cdn.gokwik.co/rto-doc/rto-predict-api.pdf)). The only official source found. |
| GoKwik order lookup and refunds (`/v3/orders/fetch`, `/v3/orders/update`, headers `gk-app-id` and `gk-app-secret`) and webhooks for payment, order and refund status | A third-party code change on [GitHub](https://github.com/pawanshukla500/shopify-youthnic/pull/34). Unverified. |
| GoKwik webhooks are usually added by GoKwik's team on the merchant's behalf, and it offers settlement reports and an API for partners | [Spur's help article](https://help.spurnow.com/en/articles/10562030-recover-abandoned-checkouts-with-gokwik-and-spur), [GoKwik's blog](https://www.gokwik.co/blog/the-benefit-of-t1-settlements). Unverified. |
| Real attribution needs a first-party pixel: a Shopify Web Pixel sends checkout events to an endpoint on your own subdomain, with a shared event ID so the browser and server copies are counted once, UTMs kept from the first page view, and consent respected | Vendor blogs ([Attribuly](https://attribuly.com/blogs/how-shopify-server-side-tracking/), [WeltPixel](https://weltpixel.com/blogs/news/shopify-checkout-extensibility-and-conversion-tracking-what-broke-what-did-not)). Check `shopify.dev` before building. |
| A cohort table groups customers by first-order month, with columns for months since, and each cell is the share who ordered again. Lifetime value is built up the same way, and is more reliable than average order value times frequency times lifespan | [Shopify's guide](https://www.shopify.com/blog/cohort-retention-analysis), plus vendor guides. Formulas are standard. |
| Indian RTO scoring uses pincode return rate, address completeness, order value, COD against prepaid and the customer's earlier returns; the common action is to verify risky orders or limit COD, not remove it | Vendor content only ([Shopflo](https://intercom.help/shopflo-a9de00772be8/en/articles/11114460-rto-automations-faqs), [Prozo](https://www.prozo.com/logistics/rto-reduction-service), [Streamoid](https://streamoid.com/resources/guide/reduce-rto-india)). Accuracy claims (87%, 42-48%) are unverified. |
| Google Ads API: a new token only reaches test accounts. Basic access (15,000 operations a day) reaches real accounts and needs an application; Google is now tying review to the Cloud project's brand verification | Google's own pages ([developer token](https://developers.google.com/google-ads/api/docs/first-call/dev-token), [access levels](https://developers.google.com/google-ads/api/docs/access-levels)). Review-time claims are secondhand. |
| Triple Whale's Moby answers questions in plain English over store data and now also suggests budget moves; Northbeam sells attribution plus media-mix modelling and incrementality tests | Vendor pages. Treat the claims as marketing. |

## What your workbooks need that the project still lacks

Done on 2026-11-17: Monthly costs and the Monthly P&L ([changelog](./changelog.md)).

| # | Item | Size | Notes |
|---|---|---|---|
| W1 | Excel download of the Monthly P&L in the workbook's layout, one sheet per brand | S | Reuse the report export; formulas for totals and shares |
| W2 | Plan against actual: monthly target orders, average order value and sales, and the cost rates (the workbook's Assumptions tab) | M | New "Monthly plan" screen; the P&L gets a Plan column and a Variance column. Plan numbers are labelled Plan, never Actual |
| W3 | Engraving and personalization as its own revenue line, and its Prozo cost | S | Needs the Shopify line named "Personalization Charge" read apart from product sales |
| W4 | Branding ads taken out of Meta spend by campaign tag, not by a typed amount | M | Campaign names carry the rule; needs your naming convention |
| W5 | Prozo freight and warehouse invoice files read straight into Monthly costs | M | Needs one real invoice sheet of each (the freight invoice has a "ProShip Freight" sheet and a "SUMMARY" sheet) |
| W6 | Shipper box cost by size and share, as in the workbook | S | Inputs on the Monthly plan screen |

## Competitor parity: what to build, in order

### Wave 1: no outside dependency, highest value for an Indian D2C brand

| # | Feature | Competitor reference | Size | Why now |
|---|---|---|---|---|
| 1 | **Customers and lifetime value**: new vs returning, repeat rate, 60 and 90 day second-order rate, cohort table, lifetime revenue and contribution per customer, payback against ad cost per new customer | Triple Whale (cohorts), Hyros (90-day LTV, payback), Lifetimely | M | Orders and customers are already stored. The Customers screen exists but is thin |
| 1b | **Link parcels to orders** (prerequisite of 2) | Every competitor ties a parcel to its order | M | **Found 2026-11-17:** none of Parker's 1,320 Prozo parcels matches a Shopify order, because Prozo's order reference (like `170609062026_1784549221363`) is its own, not the Shopify number. The way to tie them is the tracking number: read it from Shopify's fulfillments (the connection can; a CSV export cannot) and match it to the parcel's AWB. Needs Parker connected by API |
| 2 | **RTO risk scoring on your own history**: a 0-100 score per order from pincode return rate, COD or prepaid, order value, address completeness and the customer's earlier returns; a list of risky open COD orders; the score checked back against what actually returned | Shopflo, Prozo, GoKwik (all sell this) | M | Prozo shipments and orders are loaded. Nobody else shows how accurate the score was on your own orders |
| 3 | ~~Blended marketing metrics~~ | Triple Whale Summary, Madgicx | | **Already built** (MER, CAC and cost per purchase on the Marketing screens, with alerts). Only blended ROAS against contribution is missing |
| 4 | **Creative analytics**: best and worst ads by spend, ROAS, click rate, with fatigue (frequency, falling click rate) | Triple Whale Creative Cockpit, Madgicx | M | Needs Meta ad-level rows; check what the connector reads |
| 5 | **New Overview**: brand and freshness strip, Data Health panel, six headline cards with trend lines, Customize | Shopify Home, Triple Whale Summary | M | Design work from the research the last two messages |
| 6 | **Reports library** grouped Sales, Finance, Marketing, Customers, Inventory | Shopify Reports | S | |
| 7 | **All brands overview** | none of the three named (a Polar Analytics strength) | M | |

### Wave 2: needs something from you or from a vendor

| # | Feature | Blocker | Size |
|---|---|---|---|
| 8 | **GoKwik connection that reads data**: orders and payment method, settlements, COD confirmation, abandoned checkouts, and the GoKwik RTO score beside your own | GoKwik's API documentation and credentials (card already built) | M |
| 9 | **Google Ads by API** | Developer token at Basic access, OAuth client and a refresh token ([your-steps.md](./your-steps.md)); until then the file importer works | M |
| 10 | **AI question box ("ask your numbers")**: you type a question, Claude calls the app's own metric functions, and the answer carries each figure's status label and source. It never writes SQL on its own and never invents a number | An Anthropic API key you create; ongoing usage cost | L |
| 11 | **Alerts by email and WhatsApp** | An email or WhatsApp provider account | M |
| 12 | **PayU and Prozo API reads** | PayU key and salt; Prozo API access | M each |

### Wave 3: needs the app on the internet

| # | Feature | Why it waits | Size |
|---|---|---|---|
| 13 | **Hosting**: an always-on server with HTTPS, a backup copy off the machine, restricted access | Everything below needs a public address | M |
| 14 | **Real-time webhooks** from Shopify and GoKwik | A public HTTPS address | M |
| 15 | **First-party tracking pixel and multi-touch attribution** (Shopify Web Pixel, endpoint on your subdomain, shared event IDs, consent, UTM persistence) | A public address, plus privacy and consent work. The largest item in the whole plan | L |
| 16 | **Send sales back to Meta and Google** (conversion API) | Needs 15 | M |
| 17 | **AI ad automation** (budget moves, launching creatives) | Needs 10, 15 and a decision on how much the app may change ad accounts | L |

## Not planned, and why

- **Media-mix modelling and incrementality tests** (Northbeam, Triple Whale Enterprise): needs far more spend and history than two brands of this size have; the output would not be trustworthy.
- **Call tracking** (Hyros): not relevant to a webstore.
- **Ad creative generation** (Madgicx): outside a BI app's job.

## Recommended order

1. W1 Excel download and W3 engraving (the quickest wins for your workbook).
2. Wave 1 items 1, 3 and 2: lifetime value, blended metrics, then RTO scoring.
3. W2 plan against actual, then item 5 the new Overview.
4. Items 4, 6 and 7.
5. As answers arrive: items 8 and 9, then 10 and 11.
6. Wave 3 once you decide where the app will be hosted.

## What I need from you

| For | What |
|---|---|
| GoKwik (8) | Their API documentation and credentials for each brand; whether Parker and Crayola are separate accounts; one export of each GoKwik report |
| W5 | One Prozo freight invoice file and one warehouse invoice file |
| W4 | How branding campaigns are named in Meta |
| Google (9) | The developer-token application ([your-steps.md](./your-steps.md)) |
| AI box (10) | Whether you want it, and an Anthropic API key |
| Hosting (13) | Where it should live (your own computer left on, a rented server, or a hosted service) |

## Rules that stay

No number without a source and a status. A cost with no figure stays missing. Plans are labelled Plan. Scores are labelled as scores, with their measured accuracy. Every change is committed in small steps, tested, and has an exact undo.
