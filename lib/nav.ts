// Single source of truth for navigation and for each screen's data prerequisites. The sidebar,
// route lookup, and every module's empty state ("needs X, will show Y") read from here.
import {
  Layers,
  Bell,
  Boxes,
  CreditCard,
  Database,
  FileText,
  IndianRupee,
  LayoutDashboard,
  Megaphone,
  Package,
  PhoneCall,
  Settings,
  Sparkles,
  ShoppingBag,
  Truck,
  TrendingUp,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { PermissionKey } from "./access/permissions";
import { canOpen } from "./access/routes";

export type SourceKey = "shopify" | "meta_ads" | "google_ads" | "prozo" | "payu";

export const SOURCE_LABELS: Record<SourceKey, string> = {
  shopify: "Shopify",
  meta_ads: "Meta Ads",
  google_ads: "Google Ads",
  prozo: "Prozo",
  payu: "PayU",
};

export type AppModule = {
  path: string;
  title: string;
  description: string;
  /** Every one of these sources must have data. */
  requires?: SourceKey[];
  /** At least one of these sources must have data. */
  requiresAny?: SourceKey[];
  /** Inputs that aren't file imports, e.g. cost rules. */
  alsoNeeds?: string[];
  /** What the screen shows once its data exists. */
  unlocks?: string[];
  /** An app screen (settings, import wizard) rather than a view over imported data. */
  tool?: boolean;
  /** Hide the date-range and comparison controls: they'd do nothing on this screen. */
  noFilters?: boolean;
  /**
   * Planned but not built yet. The sidebar marks it "Soon" and the screen says "Coming soon". A screen is "soon" exactly
   * when it has no page of its own (a test holds the two together), so building one means deleting this flag.
   */
  soon?: boolean;
};

export type NavLeaf = AppModule & { icon: LucideIcon };
export type NavGroup = { title: string; icon: LucideIcon; children: AppModule[] };
export type NavItem = NavLeaf | NavGroup;

export function isGroup(item: NavItem): item is NavGroup {
  return "children" in item;
}

export const NAV: NavItem[] = [
  {
    path: "/",
    title: "Overview",
    icon: LayoutDashboard,
    description: "Business performance at a glance.",
  },
  {
    path: "/ask",
    title: "Ask",
    icon: Sparkles,
    description: "Ask a question about this brand in plain words and get an answer from its own figures.",
    tool: true,
    noFilters: true,
  },
  {
    path: "/sales/calls",
    title: "Sales calls",
    icon: PhoneCall,
    description: "People who left a cart: call them, log what happened, and see who ordered.",
    tool: true,
    noFilters: true,
  },
  {
    path: "/sales/team",
    title: "Calling results",
    icon: PhoneCall,
    description: "How each caller and each hour of the day is doing: calls, connect rate, interest, call-backs due.",
    tool: true,
    noFilters: true,
  },
  {
    path: "/sales/cod-confirm",
    title: "Confirm COD orders",
    icon: PhoneCall,
    description: "Unshipped cash-on-delivery orders, riskiest first: call the buyer and log what they said.",
    tool: true,
    noFilters: true,
  },
  {
    path: "/all-brands",
    title: "All brands",
    icon: Layers,
    description: "Every brand you can open, side by side: revenue, orders, ad spend and how current its data is.",
    unlocks: ["Revenue, orders and ad spend for each brand and in total", "Which brand's data is behind", "Only what your role allows in each brand"],
  },
  {
    path: "/revenue",
    title: "Revenue",
    icon: IndianRupee,
    description: "Sales, discounts, refunds and net revenue over time.",
    requires: ["shopify"],
    unlocks: [
      "Gross and net revenue",
      "Discounts, refunds and cancellations",
      "Revenue by product, location and payment method",
      "Daily, weekly and monthly trend",
    ],
  },
  {
    path: "/orders",
    title: "Orders",
    icon: ShoppingBag,
    description: "Order volume and the order lifecycle, from placed to delivered.",
    requires: ["shopify"],
    unlocks: [
      "Order counts and average order value",
      "Fulfillment and cancellation status",
      "Delivered, RTO and cancelled funnel (with Prozo data)",
    ],
  },
  {
    path: "/customers",
    title: "Customers",
    icon: Users,
    description: "New versus returning customers, repeat purchase and lifetime value.",
    requires: ["shopify"],
    alsoNeeds: ["Full order history, so first-time buyers can be told apart from repeat ones"],
    unlocks: ["New and returning customers", "Repeat purchase rate", "Customer lifetime value", "Cohort retention"],
  },
  {
    path: "/products",
    title: "Products",
    icon: Package,
    description: "Units, revenue and stock by product and SKU.",
    requires: ["shopify"],
    unlocks: ["Top and bottom sellers", "Revenue and units by SKU and category", "Product-level margin (with costs)"],
  },
  {
    title: "Marketing",
    icon: Megaphone,
    children: [
      {
        path: "/marketing/meta-ads",
        title: "Meta Ads",
        description: "Spend, clicks and the purchases Meta reports, by campaign.",
        requires: ["meta_ads"],
        unlocks: [
          "Spend, impressions, clicks, CTR, CPC and CPM",
          "Purchases and platform-reported ROAS",
          "Campaign, ad set and ad breakdowns",
        ],
      },
      {
        path: "/marketing/google-ads",
        title: "Google Ads",
        description: "Spend, clicks and the conversions Google reports, by campaign.",
        requires: ["google_ads"],
        unlocks: [
          "Spend, clicks, CTR and CPC",
          "Conversions and platform-reported ROAS",
          "Campaign, keyword and search-term breakdowns",
        ],
      },
      {
        path: "/marketing/channel-performance",
        title: "Channel Performance",
        description: "All paid channels side by side.",
        requires: ["shopify"],
        requiresAny: ["meta_ads", "google_ads"],
        unlocks: [
          "Total spend and blended MER",
          "Spend and platform-reported revenue per channel",
          "CAC alongside cost per purchase",
        ],
      },
      {
        path: "/marketing/attribution",
        title: "Attribution",
        description: "Platform-reported revenue next to actual Shopify revenue, without double counting.",
        requires: ["shopify"],
        requiresAny: ["meta_ads", "google_ads"],
        unlocks: [
          "Shopify revenue versus what Meta and Google each claim",
          "Overlap between platform claims",
          "Source breakdown, if your Shopify export carries it",
        ],
      },
      {
        path: "/marketing/order-sources",
        title: "Order sources",
        description: "Which channel brought each order in, by the buyer's first and last visit as Shopify recorded them.",
        alsoNeeds: ["Shopify connected in Settings, Connections (orders from the last 60 days)"],
        unlocks: ["Orders and value by first-visit and last-visit channel", "Meta and Google claims next to what Shopify recorded"],
      },
      {
        path: "/marketing/utm",
        title: "UTM report",
        description: "Orders and revenue by utm source, medium and campaign, for the buyer's first or last visit.",
        alsoNeeds: ["Shopify connected in Settings, Connections, or GoKwik's order report imported"],
        unlocks: ["Orders, revenue and average order by utm_source, utm_medium and utm_campaign", "Spellings of the same tag merged, untagged orders kept"],
      },
      {
        path: "/marketing/new-customers",
        title: "New customers: nCAC & nROAS",
        description: "What winning a first-time buyer costs, what each ad rupee brings back from them, and the repeat rate.",
        requires: ["shopify"],
        unlocks: ["nCAC and nROAS", "Repeat customer rate", "New customers by channel"],
      },
      {
        path: "/marketing/messaging",
        title: "WhatsApp & KwikEngage",
        description: "Orders won by messaging, with their share of all and of attributed orders, and how complete the attribution is.",
        requires: ["shopify"],
        unlocks: ["Messaging orders and revenue", "Attribution coverage", "Cart recovery by channel"],
      },
      {
        path: "/marketing/coupons",
        title: "Coupons",
        description: "Which discount codes were used, what they cost, and how coded orders compare with the rest.",
        requires: ["shopify"],
        unlocks: ["Orders and discount given per code", "Average order with and without a code"],
      },
      {
        path: "/marketing/campaign-orders",
        title: "Campaign payback",
        description: "Each Meta campaign's spend against the orders tagged with its name, and how many orders can't be credited to a campaign.",
        alsoNeeds: ["Meta Ads campaign report", "GoKwik's order report or Shopify journeys"],
        unlocks: ["Cost per order and return on spend by campaign", "The share of Meta orders whose tag matches a campaign"],
      },
      {
        path: "/marketing/abandoned-carts",
        title: "Abandoned carts",
        description: "Checkouts that were started and not finished: where buyers left, what they left behind, and which channel's buyers finish.",
        alsoNeeds: ["GoKwik's Abandoned Cart report, read in with npm run import-gokwik-carts"],
        unlocks: ["Carts and value left behind, and where in checkout buyers left", "Share of started checkouts that finish, by channel", "Products left in carts most"],
      },
      {
        path: "/marketing/traffic",
        title: "Website traffic",
        description: "Sessions, users and purchases by channel from Google Analytics, next to Shopify revenue.",
        alsoNeeds: ["Google Analytics connected in Settings, Connections"],
        unlocks: ["Sessions, engaged sessions and purchase rate by channel", "Google Analytics revenue next to Shopify's, with the gap"],
      },
      {
        path: "/marketing/behavior",
        title: "Site behavior",
        description: "Where visitors struggle, from Microsoft Clarity: dead clicks, rage clicks and errors by page.",
        alsoNeeds: ["Microsoft Clarity connected in Settings, Connections"],
        unlocks: ["Sessions per day as Clarity counts them", "Pages with the most dead clicks, rage clicks and quick-backs"],
      },
    ],
  },
  {
    title: "Profitability",
    icon: TrendingUp,
    children: [
      {
        path: "/profitability/cost-master",
        title: "Cost Master",
        description: "Product costs, packaging, shipping and payment-fee rules and fixed expenses: the inputs every margin depends on.",
        tool: true,
        noFilters: true,
        unlocks: [
          "Product cost (COGS) per SKU, typed in or imported",
          "Shipping and payment-fee rules",
          "Fixed operating expenses",
          "Which cost lines are still missing, shown on every margin",
        ],
      },
      {
        path: "/profitability/contribution-margin",
        title: "Contribution Margin",
        description: "What is left of revenue after the variable costs of selling it: product cost, shipping, returns, payment fees and marketing.",
        requires: ["shopify"],
        alsoNeeds: ["Product costs in Cost Master"],
        unlocks: ["Contribution, margin % and break-even ROAS", "Every cost marked actual, estimated, partial or missing", "Cash on delivery against paid online"],
      },
      {
        path: "/profitability/product-profitability",
        title: "Product Profitability",
        description: "Contribution by product and SKU, before marketing.",
        requires: ["shopify"],
        alsoNeeds: ["Product costs in Cost Master"],
        unlocks: ["Contribution by SKU", "Loss-making products", "Break-even ROAS for each product"],
      },
      {
        path: "/profitability/pnl",
        title: "P&L",
        description: "Revenue to operating profit, with every line marked actual, estimated or missing.",
        requires: ["shopify"],
        alsoNeeds: ["Product costs and expenses in Cost Master"],
        unlocks: ["Revenue to contribution to operating profit, month by month", "Data status for every line"],
      },
      {
        path: "/profitability/monthly-pnl",
        title: "Monthly P&L",
        description: "Your workbook's layout from real figures: revenue ex-GST, costs from the month's bills, net result, one column per month.",
        requires: ["shopify"],
        alsoNeeds: ["The month's bills in Monthly costs"],
        unlocks: ["Revenue ex-GST, logistics, gateway, marketing and fixed costs per month", "Every line as a share of revenue", "Net result before and after product cost"],
      },
      {
        path: "/profitability/monthly-plan",
        title: "Monthly plan",
        description: "Your plan for each month (orders, average order value, marketing share), set beside the real figures on the Monthly P&L.",
        tool: true,
        noFilters: true,
        unlocks: ["Plan against actual on the Monthly P&L", "The gap in orders, gross order value and marketing share", "A plan is always labelled Plan, never an actual"],
      },
      {
        path: "/profitability/monthly-costs",
        title: "Monthly costs",
        description: "Type in a month's real bills (Prozo, GoKwik, ad platforms, retainers), ex-GST, with the share of an invoice that belongs to this brand.",
        tool: true,
        noFilters: true,
        unlocks: ["Actual costs for the Monthly P&L", "Shared invoices split between brands", "A line with no bill stays missing, not zero"],
      },
    ],
  },
  {
    title: "Operations",
    icon: Truck,
    children: [
      {
        path: "/operations/shipping",
        title: "Shipping",
        description: "Shipments, couriers and shipping cost.",
        requires: ["prozo"],
        unlocks: ["Shipments by status", "Shipping cost by courier, zone and state", "Delivery time"],
      },
      {
        path: "/operations/fulfilment",
        title: "Warehouses & couriers",
        description: "Your warehouse and each courier company compared: delivery, RTO, failed attempts, time and cost.",
        requires: ["prozo"],
        unlocks: ["Performance by warehouse", "Courier companies compared, with air versus surface", "Lowest and highest RTO among couriers with enough parcels"],
      },
      {
        path: "/operations/returns-losses",
        title: "Returns, RTO, lost & drafts",
        description: "Parcels sent back, parcels lost, cancelled and refunded orders, and draft orders left open.",
        requires: ["shopify"],
        unlocks: ["RTO and lost parcel value", "Refunded orders", "Open draft orders"],
      },
      {
        path: "/operations/unmatched-orders",
        title: "Orders with no parcel",
        description: "Orders that stood but have no parcel in any courier report, so the P&L can't know whether they came back.",
        requires: ["shopify", "prozo"],
        unlocks: ["How many orders and how much revenue the RTO figure can't see", "Age, payment mode and value of each", "What Shopify says about their shipping"],
      },
      {
        path: "/operations/geography",
        title: "Where it ships & fails",
        description: "Orders, failed deliveries and returns by state, and the pincodes returning the most parcels.",
        requires: ["prozo"],
        unlocks: ["Failed and returned share by state", "Pincodes to move to prepaid-only"],
      },
      {
        path: "/operations/sla",
        title: "Delivery promise",
        description: "How many parcels arrive within the promised days, by courier and zone, and which are late now.",
        requires: ["prozo"],
        unlocks: ["On-time share and typical delivery time", "Couriers and zones compared", "Late parcels still on the way"],
      },
      {
        path: "/operations/duplicate-orders",
        title: "Duplicate orders",
        description: "Orders the same buyer placed twice with the same amount, a short time apart, and whether the extra can still be cancelled.",
        requires: ["shopify"],
        unlocks: ["Likely and possible duplicates", "Extra order value", "Extras not yet shipped"],
      },
      {
        path: "/operations/delivery",
        title: "Delivery",
        description: "Delivery performance by courier and region.",
        requires: ["prozo"],
        unlocks: ["Delivery rate and average delivery time", "Courier performance", "State and pincode breakdowns"],
      },
      {
        path: "/operations/rto",
        title: "RTO",
        description: "Orders returned to origin, and what they cost.",
        requires: ["prozo"],
        unlocks: [
          "RTO rate and value",
          "RTO by courier, state and pincode",
          "RTO cost (forward plus reverse shipping)",
          "COD versus prepaid, with Shopify orders",
        ],
      },
      {
        path: "/operations/rto-risk",
        title: "RTO risk",
        description: "Which recent cash-on-delivery orders are most likely to come back, scored from your own parcels and tested on parcels the score had not seen.",
        requires: ["prozo"],
        alsoNeeds: ["Shopify orders for the list of orders to score"],
        unlocks: ["A chance of returning for each recent COD order", "How well the score separated returns on your own parcels", "Which orders to confirm before they ship"],
      },
      {
        path: "/operations/ndr",
        title: "NDR",
        description: "Failed delivery attempts and how they resolve.",
        requires: ["prozo"],
        unlocks: ["NDR count and rate", "Resolved versus unresolved", "NDRs that ended in RTO"],
      },
      {
        path: "/operations/returns",
        title: "Returns",
        description: "Customer returns and refunds after delivery.",
        requiresAny: ["shopify", "prozo"],
        unlocks: ["Return and refund rate", "Returns by product and reason", "Return cost"],
      },
    ],
  },
  {
    title: "Inventory",
    icon: Boxes,
    children: [
      {
        path: "/inventory/stock-overview",
        title: "Stock Overview",
        description: "What the latest stock count says is in stock, where, and what it is worth.",
        requiresAny: ["prozo", "shopify"],
        unlocks: ["Available, held-for-orders and on-the-way-in stock", "Stock by warehouse", "Stock value at cost, once product costs exist"],
        tool: true,
        noFilters: true,
      },
      {
        path: "/inventory/sku-analysis",
        title: "SKU Analysis",
        description: "Stock cover and sales pace per SKU: what is out, running low, too much, or not selling.",
        requiresAny: ["prozo", "shopify"],
        unlocks: ["Days of stock per SKU", "Out, low, healthy, too much and not selling", "Stock against sales pace"],
        tool: true,
        noFilters: true,
      },
      {
        path: "/inventory/stock-alerts",
        title: "Stock Alerts",
        description: "SKUs at risk of running out, and SKUs with too much stock, against limits you set.",
        requiresAny: ["prozo", "shopify"],
        unlocks: ["Low-stock and stockout risk", "Excess and unsold stock", "Limits you set, which also raise alerts"],
        tool: true,
        noFilters: true,
      },
      {
        path: "/inventory/forecast",
        title: "Forecast",
        description: "Projected stockout dates from the recent sales pace. Estimates, not facts.",
        requiresAny: ["prozo", "shopify"],
        unlocks: ["7-day and 30-day sales pace", "Projected stockout dates", "Slower, usual and faster scenarios"],
        tool: true,
        noFilters: true,
      },
    ],
  },
  {
    title: "Payments",
    icon: CreditCard,
    children: [
      {
        path: "/payments/transactions",
        title: "Transactions",
        description: "Every payment attempt and its outcome.",
        requires: ["payu"],
        unlocks: ["Transactions by status and method", "Net amount received", "Matching against Shopify orders"],
      },
      {
        path: "/payments/payment-success",
        title: "Payment Success",
        description: "How often payments go through.",
        requires: ["payu"],
        unlocks: ["Success and failure rate", "By payment method and day"],
      },
      {
        path: "/payments/cod-cash",
        title: "COD Cash",
        description: "Cash on delivery couriers have collected, and how long the unpaid part has waited.",
        requires: ["prozo"],
        unlocks: ["COD cash waiting by age and courier", "Oldest unpaid parcels to chase"],
      },
      {
        path: "/payments/refunds",
        title: "Refunds",
        description: "Money refunded to customers.",
        requires: ["payu"],
        unlocks: ["Refund amount and rate", "Chargebacks, if your export includes them"],
      },
      {
        path: "/payments/gateway-fees",
        title: "Gateway Fees",
        description: "What the payment gateway charges.",
        requires: ["payu"],
        unlocks: ["Fees by payment method", "Fees as a share of amount collected"],
      },
    ],
  },
  {
    title: "Data",
    icon: Database,
    children: [
      {
        path: "/data/import-center",
        title: "Import Center",
        description: "Upload CSV or Excel exports from Shopify, Meta, Google, Prozo and PayU.",
        tool: true,
        noFilters: true,
      },
      {
        path: "/data/import-history",
        title: "Import History",
        description: "Every file imported, with row counts, errors and rollback.",
        tool: true,
        noFilters: true,
      },
      {
        path: "/data/data-quality",
        title: "Data Quality",
        description: "What is missing, repeated or can't be used in your imports, with why it matters and what to do.",
        tool: true,
        noFilters: true,
        unlocks: ["Checks on orders, parcels, payments, report gaps and costs", "What each import found: rejected, repeated and warned-about rows", "Why each problem matters and what to do about it"],
      },
      {
        path: "/data/reconciliation",
        title: "Reconciliation",
        description: "Shopify orders against payments and shipments, with every gap shown rather than hidden.",
        requires: ["shopify"],
        requiresAny: ["prozo", "payu"],
        unlocks: ["Orders with no matching payment or shipment", "Parcels and payments with no order", "Cancelled orders that were paid or shipped, double and mismatched payments"],
      },
      {
        path: "/data/source-check",
        title: "Source check",
        description: "Compare the dashboard with Shopify's own report for a period. A figure is Verified only when the two agree, and Mismatch when they don't.",
        tool: true,
        noFilters: true,
      },
    ],
  },
  {
    path: "/reports",
    title: "Reports",
    icon: FileText,
    description: "Ready-made Excel workbooks: daily, marketing, product, shipping and RTO, payments, profit and loss, and data trust.",
    tool: true,
  },
  {
    path: "/alerts",
    title: "Alerts",
    icon: Bell,
    description: "Threshold-based alerts on revenue, spend, RTO, stock and more.",
    tool: true,
    noFilters: true,
  },
  {
    title: "Settings",
    icon: Settings,
    children: [
      {
        path: "/settings",
        title: "Access overview",
        description: "Who has an account, which roles exist, and the recent changes to both.",
        tool: true,
        noFilters: true,
      },
      {
        path: "/settings/users",
        title: "Users",
        description: "Accounts that can sign in, and the roles that decide what each person can see and do.",
        tool: true,
        noFilters: true,
      },
      {
        path: "/settings/team",
        title: "Team setup",
        description: "Add your whole team at once, then hand out each person's sign-in: ID, temporary password, role and address.",
        tool: true,
        noFilters: true,
      },
      {
        path: "/settings/roles",
        title: "Roles",
        description: "What each role allows, and custom roles for people who need a different mix.",
        tool: true,
        noFilters: true,
      },
      {
        path: "/settings/brands",
        title: "Brands",
        description: "The brands you can open, your role in each, and adding a new one. Each brand keeps its own data, team, imports and alerts.",
        tool: true,
        noFilters: true,
      },
      {
        path: "/settings/business",
        title: "Business",
        description: "Your business name, currency, time zone and the month your financial year starts.",
        tool: true,
        noFilters: true,
      },
      {
        path: "/settings/backups",
        title: "Backups",
        description: "Automatic copies of the database, each proven to restore, how many are kept, and a button to make one now. Owners only.",
        tool: true,
        noFilters: true,
      },
      {
        path: "/settings/connections",
        title: "Connections",
        description: "Add each platform's key once and the app reads it by itself, as often as you choose, with a button to read it right now.",
        tool: true,
        noFilters: true,
      },
      {
        path: "/settings/webhooks",
        title: "Webhooks",
        description: "The address Prozo and Proship call to tell the app something happened, and the calls received so far.",
        tool: true,
        noFilters: true,
      },
      {
        path: "/settings/integrations",
        title: "Integrations",
        description: "How each source reaches the app, which files have come in, and which reports the app can read.",
        tool: true,
        noFilters: true,
      },
      {
        path: "/settings/activity",
        title: "Activity log",
        description: "Everything that changed, who did it and when: account and role changes, settings, costs, imports and downloads.",
        tool: true,
        noFilters: true,
      },
    ],
  },
];

/** Whether the date-range and comparison controls do nothing here: an unknown screen, one that opts out, or one not built yet. */
export function hidesFilters(appModule: AppModule | undefined): boolean {
  return appModule === undefined || appModule.noFilters === true || appModule.soon === true;
}

/** The navigation a person with these permissions sees: screens they can't open are left out, and so are groups that end up empty. */
export function visibleNav(granted: ReadonlySet<PermissionKey>): NavItem[] {
  return NAV.flatMap((item): NavItem[] => {
    if (isGroup(item)) {
      const children = item.children.filter((child) => canOpen(granted, child.path));
      return children.length > 0 ? [{ ...item, children }] : [];
    }
    return canOpen(granted, item.path) ? [item] : [];
  });
}

export function allModules(): AppModule[] {
  return NAV.flatMap((item) => (isGroup(item) ? item.children : [item]));
}

export function findModule(path: string): AppModule | undefined {
  return allModules().find((module) => module.path === path);
}

/** The group whose children live under this pathname, e.g. "/marketing/meta-ads" -> Marketing. */
export function findGroupForPath(pathname: string): NavGroup | undefined {
  return NAV.filter(isGroup).find((group) => group.children.some((child) => child.path === pathname));
}

/** The group a bare prefix like "/marketing" refers to, so it can redirect to its first screen. */
export function findGroupByPrefix(pathname: string): NavGroup | undefined {
  return NAV.filter(isGroup).find((group) => group.children[0]?.path.startsWith(`${pathname}/`));
}

// ---------------------------------------------------------------------------------------------------------------
// How the sidebar presents the screens above. Pure presentation: no path, permission or page changes, and a screen
// that is not named here still shows (under "More"), so nothing can silently drop out of the menu.
// ---------------------------------------------------------------------------------------------------------------

/** The headings the sidebar lists the top-level items under, in order. */
export const NAV_SECTIONS: readonly { label: string; titles: readonly string[] }[] = [
  { label: "Home", titles: ["Overview", "Ask", "All brands"] },
  { label: "Act", titles: ["Confirm COD orders", "Sales calls", "Calling results", "Alerts"] },
  {
    label: "Analyze",
    titles: ["Revenue", "Orders", "Customers", "Products", "Marketing", "Profitability", "Operations", "Inventory", "Payments"],
  },
  { label: "Manage", titles: ["Data", "Reports", "Settings"] },
];

export type NavSection = { label: string; items: NavItem[] };

/** Splits the (already permission-filtered) menu into the sections above; anything unlisted goes last under "More". */
export function sectionedNav(items: NavItem[]): NavSection[] {
  const byTitle = new Map(items.map((item) => [item.title, item]));
  const used = new Set<string>();
  const sections: NavSection[] = [];
  for (const section of NAV_SECTIONS) {
    const found = section.titles.flatMap((title) => byTitle.get(title) ?? []);
    for (const item of found) used.add(item.title);
    if (found.length > 0) sections.push({ label: section.label, items: found });
  }
  const rest = items.filter((item) => !used.has(item.title));
  if (rest.length > 0) sections.push({ label: "More", items: rest });
  return sections;
}

/** Sub-headings inside the long groups, so twelve screens read as four small clusters. */
const SUBHEADINGS: Record<string, readonly { label: string; paths: readonly string[] }[]> = {
  Marketing: [
    { label: "Paid ads", paths: ["/marketing/meta-ads", "/marketing/google-ads", "/marketing/channel-performance", "/marketing/campaign-orders"] },
    { label: "Sources and customers", paths: ["/marketing/attribution", "/marketing/order-sources", "/marketing/utm", "/marketing/new-customers"] },
    { label: "Messaging and offers", paths: ["/marketing/messaging", "/marketing/coupons"] },
    { label: "Website", paths: ["/marketing/abandoned-carts", "/marketing/traffic", "/marketing/behavior"] },
  ],
  Profitability: [
    { label: "Profit", paths: ["/profitability/pnl", "/profitability/contribution-margin", "/profitability/product-profitability", "/profitability/cost-master"] },
    { label: "Month by month", paths: ["/profitability/monthly-pnl", "/profitability/monthly-plan", "/profitability/monthly-costs"] },
  ],
  Operations: [
    { label: "Shipping", paths: ["/operations/shipping", "/operations/fulfilment", "/operations/delivery", "/operations/sla"] },
    { label: "Returns and RTO", paths: ["/operations/rto", "/operations/rto-risk", "/operations/ndr", "/operations/returns", "/operations/returns-losses", "/operations/unmatched-orders"] },
    { label: "Where and who", paths: ["/operations/geography", "/operations/duplicate-orders"] },
  ],
  Settings: [
    { label: "People and access", paths: ["/settings", "/settings/users", "/settings/team", "/settings/roles"] },
    { label: "Brand and business", paths: ["/settings/brands", "/settings/business"] },
    { label: "Connections", paths: ["/settings/connections", "/settings/integrations", "/settings/webhooks"] },
    { label: "Safety", paths: ["/settings/backups", "/settings/activity"] },
  ],
};

export type NavBlock = { label?: string; children: AppModule[] };

/** A group's screens as labelled blocks. A group without sub-headings (or a screen not listed) stays in one unlabelled block. */
export function childBlocks(group: NavGroup): NavBlock[] {
  const plan = SUBHEADINGS[group.title];
  if (!plan) return [{ children: group.children }];
  const placed = new Set<string>();
  const blocks: NavBlock[] = [];
  for (const { label, paths } of plan) {
    const children = paths.flatMap((path) => group.children.find((child) => child.path === path) ?? []);
    for (const child of children) placed.add(child.path);
    if (children.length > 0) blocks.push({ label, children });
  }
  const rest = group.children.filter((child) => !placed.has(child.path));
  if (rest.length > 0) blocks.push({ label: blocks.length > 0 ? "Other" : undefined, children: rest });
  return blocks;
}

/** The three calling screens, which are one job (phone people and log what they said) and so one menu entry with tabs. Their addresses stay as they were. */
export const CALL_DESK_PATHS = ["/sales/cod-confirm", "/sales/calls", "/sales/team"] as const;

function callDeskLeaves(nav: readonly NavItem[]): NavLeaf[] {
  return CALL_DESK_PATHS.flatMap((path) => nav.filter((item): item is NavLeaf => !isGroup(item) && item.path === path));
}

/** In the sidebar sections, the calling screens a person may open become one "Call desk" entry that opens the first of them. */
export function collapseCallDesk(sections: NavSection[]): NavSection[] {
  return sections.map((section) => {
    const desk = callDeskLeaves(section.items);
    if (desk.length < 2) return section;
    const entry: NavLeaf = { ...desk[0], title: "Call desk", description: "Phone orders to confirm, people who left a cart, and how each caller is doing." };
    const drop = new Set(desk.map((leaf) => leaf.path));
    const items: NavItem[] = [];
    for (const item of section.items) {
      if (!isGroup(item) && item.path === desk[0].path) items.push(entry);
      else if (isGroup(item) || !drop.has(item.path)) items.push(item);
    }
    return { ...section, items };
  });
}

/** When the page belongs to a labelled cluster of two or more screens, that cluster for a tab strip; otherwise null. */
export function siblingTabs(nav: NavItem[], pathname: string): { label: string; items: AppModule[] } | null {
  const desk = callDeskLeaves(nav);
  if (desk.length >= 2 && desk.some((leaf) => leaf.path === pathname)) return { label: "Call desk", items: desk };
  for (const item of nav) {
    if (!isGroup(item)) continue;
    for (const block of childBlocks(item)) {
      if (!block.label || block.label === "Other") continue;
      const items = block.children.filter((child) => !child.soon);
      if (items.length >= 2 && items.some((child) => child.path === pathname)) return { label: block.label, items };
    }
  }
  return null;
}
