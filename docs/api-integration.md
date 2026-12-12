# API integration guide: what each platform needs

Researched 12 Dec 2026 from the platforms' public pages and your logged-in dashboards (read only: nothing was created, no key was generated).
Items marked **(unverified)** come from search summaries or memory and must be checked against the platform's own docs before you build on them.

Rule for all of them: keys go into the app's Connections screen (they are sealed in the database), never into chat, files in git, or screenshots.

| Platform | Self-serve API? | What you must do | What the app reads | Status in the app |
|---|---|---|---|---|
| Shopify (both brands) | Yes | In each store: Settings > Apps > Develop apps. Give the app read_orders, read_products, read_inventory, read_customers, **read_all_orders** (orders older than 60 days) and **read_draft_orders** (draft orders). | Orders, order sources, products, stock, draft orders | Orders, sources, products, stock built. Draft orders built (needs the new permission). |
| Meta Ads | Yes | Meta Business Settings > Users > System users: make a system user, give it the ad accounts (read only), generate a long-lived token with ads_read. Note the ad account ids (Crayola has a second account "Luxor Crayola (Brand)"). | Daily campaign spend, clicks, impressions, purchases and value | Built (Connections). Needs your token. |
| Google Ads | Yes, with an approved developer token | Developer token from a manager (MCC) account, plus OAuth consent. See docs/google-ads-setup.md. | Daily campaign cost and conversions | Built. Needs token and OAuth. |
| Google Analytics 4 | Yes | Google Cloud project: enable the Analytics Data API, make a service account, add its email as a Viewer on each GA4 property. Property ids: Parker 548246461, Crayola 548065648. | Sessions, users, purchases, revenue by channel and day | Built. Needs the service-account key. Fixes the missing users and purchases columns. |
| Microsoft Clarity | Yes, limited | Clarity project > Settings > Data Export: generate an API token per project. The export covers only the last 1 to 3 days per call and a small daily call limit **(unverified)**, so the app has to read every day to build a history. | Sessions, dead clicks, quick backs, scroll depth by day | Built. Needs a token per project. Today only the 30-day snapshot is loaded. |
| GoKwik (checkout, abandoned carts) | No public developer portal found | Ask your GoKwik account manager for API access, or a scheduled report to email or SFTP. GoKwik does publish an RTO-predict API (PDF) for checkout; it does not give orders or carts. **(unverified for other APIs)** | Orders, payments, abandoned carts | Loaded by downloading reports. Live read waits on GoKwik. |
| KwikEngage (GoKwik's WhatsApp marketing) | No public docs found | Its keys and webhook URLs are made inside the KwikEngage dashboard; ask support for message-level data (sent, delivered, read, clicked, converted). **(unverified)** | Messages sent and read per campaign | Orders from it are tracked through the buyer's visit (utm source kwikengage). Messages sent need an export. |
| Proship / Prozo (courier, warehouse) | Not self-serve | Prozo gives API credentials, docs and a sandbox on request (sales@prozo.com or your account manager; the contact form on prozo.com/logistics/api-integration-suite). The suite covers forward and reverse shipments, tracking with webhooks (picked up, in transit, out for delivery, delivered, NDR, RTO), COD remittance and bulk data. | Parcels, NDR, RTO, returns, COD remittance | Importing the MIS file works. Webhook receiver built (needs a public address). Reverse (customer return) parcels need the API or a reverse-shipment report. |
| PayU | Yes for reports, key and salt based | Merchant key and salt from the PayU dashboard (do not paste them in chat). Settlement and transaction reports can be requested by API **(unverified)**. | Payments, fees, settlements | Loaded by report download. |

## Request for Prozo / Proship (copy and send)
"Please enable API access for our ProShip accounts (Luxor Parker and Luxor Crayola): credentials, documentation and sandbox. We need: shipment list with all statuses and dates, NDR actions and reasons, reverse (customer return) shipments, COD remittance, and the tracking webhook."

## Request for GoKwik and KwikEngage (copy and send)
"Please share API or scheduled-export access for our merchant accounts: orders, payments, abandoned checkouts (with source, UTM and recovery status), and for KwikEngage the message log per campaign (sent, delivered, read, clicked, ordered)."

## Order of effort (most value first)
1. Shopify: add read_all_orders and read_draft_orders (5 minutes, you).
2. Meta system-user token (15 minutes, you).
3. GA4 service account (30 minutes, you).
4. Clarity tokens (5 minutes each, you).
5. Send the two requests above (Prozo, GoKwik).
