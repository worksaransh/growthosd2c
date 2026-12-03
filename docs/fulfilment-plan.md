# Prozo warehouse and Proship: plan

Written 2026-12-03. **Proship is Prozo's own shipping aggregator** (listed on the Shopify App Store as "Proship by Prozo"): it books couriers for you. The **Prozo warehouse** stores and packs the stock. So one company, two roles. Evidence from your own data: Parker's parcels all leave the warehouse "Prozo Disribution" (spelled that way in the report), and the courier field carries Proship-style service names such as `Xpressbees_FWD_AIR_REG`, meaning company, direction (FWD forward, RVP return pickup), mode (AIR or SURFACE) and service type (REG regular). Crayola's stock sits at the location `Prozo_GUR05`.

## What each one gives the dashboard
| | Role | Data it can give | How the app gets it today |
|---|---|---|---|
| Prozo warehouse | Stock and packing | Stock by SKU and location; dispatches; inbound | Stock file import (Prozo stock report) |
| Proship (couriers) | Booking and tracking | Parcels, status, NDR, COD collected and remitted, charges, weight | Prozo shipments report and NDR report import |

## Built (2026-12-03)
- **Operations, Warehouses & couriers** screen: each warehouse and each courier company side by side (shipments, delivered share, RTO rate, delivery time, cost per shipment), air versus surface, and the lowest and highest RTO among couriers with at least 30 parcels.
- Service names are read apart (`lib/metrics/courier-service.ts`), so six spellings of five companies become five rows. A name that doesn't follow the pattern is left whole, never guessed.
- New splits (warehouse, courier company, air or surface) in the shipment figures, tested against the database.

## Known data problem (found while building)
About 87% of Parker's parcels show a failed delivery attempt. That isn't believable: the report's attempt column includes successful deliveries. The new screen leaves that figure out. It is the same issue as step 4 in [your-steps.md](./your-steps.md): re-import Parker's shipments and NDR with the fixed mapping.

## Next, in order
1. **Parker's parcels and orders (done 2026-12-03, partly):** parcels are now tied to Shopify orders by tracking number (AWB), because Prozo's own order reference is not the Shopify order. 916 of 1,320 parcels are linked (0 before). The other 404 shipped before the 60 days Shopify lets the app read: add the `read_all_orders` scope to the Shopify app, release the version, then move the order cursor back once. Still to do: re-import Parker's shipments and NDR with the fixed mapping.
2. **Sample Proship exports (needed from you).** I can only read a report whose columns I have seen. Please send one real export, with customer details removed or not, of each: shipments or manifest, NDR, COD remittance, and the billing or weight-discrepancy report if Proship has one. Then I will map them exactly as the Prozo ones were.
3. **Weight and charge reconciliation:** compare the weight Proship billed with the weight you declared, and flag parcels charged more. This is where aggregators most often overcharge.
4. **COD remittance tracking:** cash collected on delivery against cash paid to you, by courier, with days outstanding. The shipments already carry the dates.
5. **Courier alerts:** an alert when a courier's RTO rate or delivery time moves past a limit you set (the alerts screen already supports thresholds).
6. **Warehouse stock link:** stock cover per Prozo location against sales rate, so a reorder is flagged before stock-out.
7. **API instead of files:** ask your Prozo account manager for API credentials and documentation for both Prozo (warehouse) and Proship. The Connections screen already has a Prozo card that stores the key; I build the reader once I have their documentation.

## Questions only you can answer
- Do Parker and Crayola share one Prozo account, or does each have its own?
- Does Proship book every courier parcel, or do some go through couriers you contracted directly?
- Do you want RTO charged back to a courier when it was their fault (for example failed-delivery claims)?
