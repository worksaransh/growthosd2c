# CRM layer and what to add next

## What the CRM layer does today

| Need | Where | How it works |
|---|---|---|
| Abandoned cart, but the buyer **already ordered** | Marketing → Abandoned carts → "Who these buyers are" | A cart carries a one-way fingerprint of the buyer's phone and email. An order is tied the same way through its customer. A cart followed by an order from that buyer is "Bought afterwards". |
| Buyer **abandoned more than once** (repeat) | same screen | Carts are grouped per buyer; buyers with 2 or more carts are listed with value, products left, and whether they bought since. |
| Known customer with a cart still open | same screen | Largest first, with name, phone and past orders (shown only to roles that can open Customers). A call/WhatsApp list. |
| Order **placed twice by mistake** | Operations → Duplicate orders | Same customer, same amount, within a day. "Likely" = same items within an hour. Shows whether the extra is already cancelled, not shipped (cancel it) or shipped. Nothing is changed from here. |

Limits, stated on the screens: the GoKwik report's phone and email are **not stored**, only a salted one-way fingerprint, so a buyer who has never ordered cannot be named or called from here. "Bought afterwards" means the customer has a later order, not that it was the same basket. Orders with no customer cannot be checked for twins.

To fill it for a brand, read GoKwik's Abandoned Cart report again: `npm run import-gokwik-carts -- --brand "<brand>" --file <csv> --yes`.

## What an expert would add next, in order of money

**1. Recover the carts (highest return).** about ₹51 lakh sits in Parker's abandoned carts, 76% of them lost at the payment step, and 7% of carts were followed by an order from the same buyer anyway.
- A daily "call or message these" list: known customers, open cart over a value, newest first, with the product and the step they left at; mark each as contacted / bought / not interested so one person is never chased twice.
- Payment-step failures split by method (UPI vs card vs COD-to-prepaid): ask GoKwik/PayU for the failure reason per cart.
- Measure recovery honestly: share of messaged carts that ordered within 7 days against a not-messaged group.

**2. One customer record (a real CRM).** A page per customer: all orders, carts, parcels, returns, refunds, messages sent, lifetime value, next-order estimate. Today these live on separate screens. Add tags (VIP, RTO-prone, serial returner) and notes.

**3. Stop losses at the door.**
- Duplicate orders: an alert when a likely duplicate arrives, and a one-click "open in Shopify" link, so it is cancelled before it ships (today 0 of the latest are still cancellable, all had shipped).
- RTO-prone buyers: flag a repeat returner or a risky pincode at order time (RTO risk already scores orders; connect it to the customer record and to the confirm-by-call step).
- COD to prepaid nudges for high-risk COD orders.

**4. Segments and lifecycle.** First-time vs repeat, lapsed 60/90 days, high value, discount-only buyers, by product (refill buyers are a reorder market: pens need ink). Export a segment as CSV to WhatsApp/KwikEngage.

**5. Close the loop with messaging.** KwikEngage sent / delivered / read / cost per campaign so cart messages show cost per recovered order. Needs their API or a report.

**6. Truth in numbers.**
- Link every parcel to its order (Prozo's reference is not the Shopify number; ask for it in the report or push the AWB back to Shopify). Without this, returns and RTO cannot be tied to customers.
- GA4 connected live, Meta and Google Ads via API (needs your approvals), so spend is current without file uploads.
- A "what changed" daily digest by email: yesterday against the usual, the three things that moved.

**7. Product decisions the data can already support.** Cart-to-order rate per product (the top abandoned variant is far above its sales share: check price, stock and the personalisation step), and size/variant gaps.

**8. Running it as a product.** Billing, scheduled reports by email, a tracking pixel (first-party attribution), multi-user audit, hosting with HTTPS. These matter only once the daily loop above is in use.

## Decisions for you

1. Should phone numbers of **never-ordered** cart buyers be kept so they can be called? Today they are not (a privacy choice). Keeping them makes the recovery list many times larger (175 carts are from known customers; 4,226 are from people who never ordered) but means holding customers' contact data from a report; it needs your decision and a retention rule.
2. Who may see names and phones (today: roles that can open Customers).
