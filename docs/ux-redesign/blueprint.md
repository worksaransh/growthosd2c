# Page-wise redesign blueprint (proposal, nothing implemented)

Date: 14 Dec 2026. Companion to `Complete_UI_UX_Redesign_Strategy.pptx`. Screenshots are in `shots/`.

**How this was made.** Live first-screen captures of 9 screens (Overview, Revenue, Orders, Channel Performance, P&L, Confirm COD, Import Center, Stock Overview, Settings) from the signed-in app on 14 Dec 2026, plus a read of `lib/nav.ts` (75 entries) and the shell components. Pages not captured live are described from code and marked *(code only)*. Mobile and tablet were **not** seen on a device (the browser window could not be resized); `components/shell/MobileNav.tsx` shows a hamburger drawer exists.

**Rules for every change:** no backend, calculation, schema, permission or data change; no feature removed (screens are regrouped, not deleted); every old URL keeps working through redirects; the Actual / Calculated / Partial / Missing trust labels stay.

## Shell (all pages)

| Section | Details |
|---|---|
| Existing design | Sidebar with 17 top-level items and 75 entries; header with date range, comparison, Ctrl K search, account; freshness bar ("Data up to ..."); red parcel warning; two-step sign-in nudge on every page; title, subtitle, date line, scope line. |
| Problems | Action items (Ask, Sales calls, Confirm COD, All brands) sit among analysis modules. Marketing has 12 children, Settings 11. Expanded groups scroll inside the sidebar. Three messages compete above every page title. |
| Proposed design | Six groups: Home, Act, Analyze, Data, Reports, Settings. Tabs inside modules. "All brands" moves into the brand switcher. One status strip ("Data: 1 source behind") opens a tray; the two-step nudge moves to the account menu. Breadcrumbs on pages two levels deep. |
| Layout | Left rail 240 px (icon rail on tablet, bottom tabs on phone); header 56 px; content max width 1280; page gutter 24. |
| Components | Sidebar group, tab bar, status strip + tray, breadcrumb, brand switcher with roll-up. |
| Interactions | Ctrl K gains actions ("Add cost", "Import orders"); G-then-letter jumps; active group remembered. |
| Responsive | Phone: bottom bar Home / Act / Analyze / More plus drawer. Tablet: icon rail. |
| Priority | **Critical** (navigation), **High** (status strip). |

## Overview (`/`)

| Section | Details |
|---|---|
| Existing design | "Business performance": three banners, title, date line, "Behind: Prozo / 2 things to look at", five sales tiles (gross, net, orders, units, AOV), net revenue chart below the fold. |
| Problems | Answers "what sold", not "what needs me". Alerts are small links. Profit, COD share, RTO, stock are elsewhere. Trust badge text on each tile adds noise. |
| Proposed design | "Needs you today" strip (COD to confirm, open alerts, data behind) then four hero KPIs (net revenue, contribution, orders, RTO rate) with sparklines, trend chart (net revenue vs contribution), "What changed" insights, module snapshots, recent activity. |
| Layout | Row 1 Needs-you strip; row 2 four KPIs; row 3 chart (8 cols) + What changed (4 cols); row 4 module snapshots; row 5 activity. |
| Components | KPI card v2, insight card, snapshot row, activity feed. |
| Interactions | Strip items deep-link to the queue; KPI click opens the module; hover on status dot shows source and formula. |
| Responsive | KPIs 2-up; chart full width; strip becomes a swipeable card. |
| Priority | **Critical** |

## Revenue, Orders, Customers, Products *(Revenue and Orders captured; others code only)*

| Section | Details |
|---|---|
| Existing design | Title, subtitle, date line, KPI tiles (7 on Revenue, 6 on Orders), then charts and tables ("From gross to net"). |
| Problems | Tile rows end with orphans (5+2, 5+1). Table is far down. No saved views or column control observed. |
| Proposed design | 4-up KPI grid (3 secondary KPIs collapse under "More"), chart + table side by side, filter chips, saved views, column chooser, density toggle, bulk export. |
| Layout | KPI row, chart row, table with sticky header. |
| Components | KPI card v2, DataTable v2 (chips, views, bulk bar), drawer for row detail. |
| Interactions | Click a row for a side drawer; sort and filter state in the URL (already how filters work). |
| Responsive | Table rows stack; key figure right-aligned; filters in a sheet. |
| Priority | **High** |

## Marketing (12 pages to 5)

| Section | Details |
|---|---|
| Existing design | Meta Ads, Google Ads, Channel Performance, Attribution, Order sources, New customers, WhatsApp, Coupons, Campaign payback, Abandoned carts, Website traffic, Site behaviour. Channel Performance (captured) is a full-page "No Meta Ads or Google Ads data" card. |
| Problems | Twelve peers, with dead-end empty pages. |
| Proposed design | Paid ads (tabs Meta, Google, Channel performance, Campaign payback), Attribution and sources (Attribution, Order sources), New customers (nCAC and nROAS), Messaging and offers (WhatsApp, Coupons), Site (Traffic, Behaviour, Abandoned carts). Empty state shows a ghost preview with one "Connect Meta Ads" button; nav item gets a "Setup" tag. |
| Layout | Page header, tab bar, KPI row, chart, table. |
| Components | Tab bar, empty state with ghost preview, connection status chip. |
| Interactions | Tab choice remembered; deep links keep working via redirects. |
| Responsive | Tabs scroll horizontally. |
| Priority | **High** |

## Profitability: P&L, Contribution, Product profitability, Monthly P&L, Cost Master

| Section | Details |
|---|---|
| Existing design (P&L captured) | KPIs: Operating profit "—" (Missing), contribution, margin, revenue kept; two amber notices ("can't be worked out yet", "costs left out"); then the P&L table with a trust column. |
| Problems | The headline number is blank and two warnings push the table down. |
| Proposed design | Contribution as the hero when operating profit is missing; one collapsible "Data caveats" bar listing what is left out with links to Cost Master; waterfall chart (net revenue to contribution to profit) above the table. |
| Layout | Hero KPIs, waterfall, caveat bar, P&L table with sparkline column. |
| Components | Waterfall chart, caveat bar, inline "Add cost" drawer. |
| Interactions | Clicking a caveat line opens the cost form in a drawer; no page change. |
| Responsive | Table scrolls horizontally with a sticky first column. |
| Priority | **High** |

## Act: Confirm COD orders, Sales calls

| Section | Details |
|---|---|
| Existing design (Confirm COD captured) | Three tiles (To confirm 15, Call-backs 0, Done 0), explainer, tabs, then one tall card per order with buyer, phone/WhatsApp, return-risk note, outcome select, date, note, Save. |
| Problems | Fifteen cards of three inputs each; no bulk action; no keyboard flow; two sibling screens. |
| Proposed design | "Call desk" with Confirm COD and Sales calls as tabs. Left: compact queue sorted by return risk. Right: detail panel with outcome chips (Confirmed, No answer, Cancel, Call back), date only for Call back, optional note. Save advances to the next order. Undo toast. |
| Layout | 40/60 split; tiles shrink to a tab-count row. |
| Components | Queue list, detail panel, chip group, undo toast. |
| Interactions | J/K to move, 1 to 4 to pick outcome, Enter to save; calling-hours reminder stays. |
| Responsive | Phone shows the queue; tapping opens the detail as a full screen. |
| Priority | **High** |

## Operations *(code only)*

11 pages regroup into four tabbed pages: Shipping (Shipping, Warehouses and couriers, Delivery), Returns and RTO (RTO, RTO risk, NDR, Returns, Returns losses), Delivery promise (Delivery promise, SLA, Fulfilment), Geography (Where it ships and fails). Duplicate orders moves to Act. Priority **Medium**.

## Inventory (Stock Overview captured)

Existing: info note, eight KPI tiles, warning "Stock value covers 3 of 105 SKUs", by-warehouse table. Problem: the warning is a dead-end text link. Proposed: inline "Add cost" drawer from the warning, low-stock rows at the top, tabs for Overview, SKU analysis, Alerts, Forecast. Priority **Medium**.

## Payments *(code only)*

Five pages become two tabbed pages: Transactions and success; Cash, refunds and fees. Priority **Medium**.

## Data (Import Center captured)

Existing: a five-step wizard (Source, Upload, Columns, Review, Import) with source cards showing record counts and date ranges. This is a strength. Proposed: keep; remember the last source, show sync health inline, merge Connections here as a tab. Priority **Medium**.

## Reports and Alerts *(code only)*

Alerts feed the Home "Needs you" strip. Reports gain a "Scheduled" tab (schedule work is in the working tree and untouched by this proposal). Priority **Low**.

## Settings (Access overview captured)

Existing: lands on "Access overview" (counts and a recent-activity list); 11 children. Proposed: five sections (People and access: Users, Team setup, Roles, Access overview; Brands and business; Connections: Connections, Integrations, Webhooks; Backups; Activity log). Land on People and access. Priority **Medium**.

## Visual references

| Screen | File |
|---|---|
| Overview | `shots/app-overview.jpg` |
| Revenue | `shots/app-revenue.jpg` |
| Orders | `shots/app-orders.jpg` |
| Channel Performance | `shots/app-channel.jpg` |
| P&L | `shots/app-pnl.jpg` |
| Confirm COD | `shots/app-cod.jpg` |
| Import Center | `shots/app-import.jpg` |
| Stock Overview | `shots/app-stock.jpg` |
| Settings | `shots/app-settings.jpg` |
| Benchmarks | `shots/bm-*.jpg` (public marketing pages of Stripe, Linear, Notion, Shopify, Ramp, Triple Whale, Apple) |

Captures contain real business figures for the Luxor parker brand; keep this folder private.
