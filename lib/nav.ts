// Single source of truth for navigation and for each screen's data prerequisites. The sidebar,
// route lookup, and every module's empty state ("needs X, will show Y") read from here.
import {
  Bell,
  Boxes,
  CreditCard,
  Database,
  FileText,
  IndianRupee,
  LayoutDashboard,
  Megaphone,
  Package,
  Settings,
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
    ],
  },
  {
    title: "Profitability",
    icon: TrendingUp,
    children: [
      {
        path: "/profitability/cost-master",
        soon: true,
        title: "Cost Master",
        description: "Product costs, shipping and payment-fee rules and fixed expenses: the inputs every margin depends on.",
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
        soon: true,
        title: "Contribution Margin",
        description: "What is left of revenue after the variable costs of selling it.",
        requires: ["shopify"],
        alsoNeeds: ["Product costs (COGS)", "Shipping and payment fee costs"],
        unlocks: ["Contribution profit and margin %", "Which cost components are included and which are missing"],
      },
      {
        path: "/profitability/product-profitability",
        soon: true,
        title: "Product Profitability",
        description: "Contribution by product and SKU.",
        requires: ["shopify"],
        alsoNeeds: ["Product costs (COGS)"],
        unlocks: ["Contribution by SKU", "Loss-making products", "Margin against ad spend and RTO cost"],
      },
      {
        path: "/profitability/pnl",
        soon: true,
        title: "P&L",
        description: "Revenue to operating profit, with every line marked actual, estimated or missing.",
        requires: ["shopify"],
        alsoNeeds: ["Product costs (COGS)", "Fixed operating expenses"],
        unlocks: ["Revenue to contribution to operating profit", "Data status for every line"],
      },
    ],
  },
  {
    title: "Operations",
    icon: Truck,
    children: [
      {
        path: "/operations/shipping",
        soon: true,
        title: "Shipping",
        description: "Shipments, couriers and shipping cost.",
        requires: ["prozo"],
        unlocks: ["Shipments by status", "Shipping cost by courier, zone and state", "Delivery time"],
      },
      {
        path: "/operations/delivery",
        soon: true,
        title: "Delivery",
        description: "Delivery performance by courier and region.",
        requires: ["prozo"],
        unlocks: ["Delivery rate and average delivery time", "Courier performance", "State and pincode breakdowns"],
      },
      {
        path: "/operations/rto",
        soon: true,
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
        path: "/operations/ndr",
        soon: true,
        title: "NDR",
        description: "Failed delivery attempts and how they resolve.",
        requires: ["prozo"],
        unlocks: ["NDR count and rate", "Resolved versus unresolved", "NDRs that ended in RTO"],
      },
      {
        path: "/operations/returns",
        soon: true,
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
        soon: true,
        title: "Stock Overview",
        description: "What is in stock, where, and what it is worth.",
        requires: ["prozo"],
        unlocks: [
          "Available, reserved and in-transit stock",
          "Stock by warehouse",
          "Inventory value, once product costs exist",
        ],
      },
      {
        path: "/inventory/sku-analysis",
        soon: true,
        title: "SKU Analysis",
        description: "Stock cover and movement per SKU.",
        requires: ["prozo", "shopify"],
        unlocks: ["Days of stock per SKU", "Fast, slow and dead stock", "Stock against sales velocity"],
      },
      {
        path: "/inventory/stock-alerts",
        soon: true,
        title: "Stock Alerts",
        description: "SKUs at risk of running out, and SKUs with too much stock.",
        requires: ["prozo", "shopify"],
        unlocks: ["Low-stock and stockout risk", "Excess inventory", "Thresholds you set in Settings"],
      },
      {
        path: "/inventory/forecast",
        soon: true,
        title: "Forecast",
        description: "Projected stockout dates from sales velocity. Estimates, not facts.",
        requires: ["prozo", "shopify"],
        unlocks: [
          "7-day and 30-day sales velocity",
          "Projected stockout dates",
          "Conservative, normal and aggressive scenarios",
        ],
      },
    ],
  },
  {
    title: "Payments",
    icon: CreditCard,
    children: [
      {
        path: "/payments/transactions",
        soon: true,
        title: "Transactions",
        description: "Every payment attempt and its outcome.",
        requires: ["payu"],
        unlocks: ["Transactions by status and method", "Net amount received", "Matching against Shopify orders"],
      },
      {
        path: "/payments/payment-success",
        soon: true,
        title: "Payment Success",
        description: "How often payments go through.",
        requires: ["payu"],
        unlocks: ["Success and failure rate", "By payment method and day"],
      },
      {
        path: "/payments/refunds",
        soon: true,
        title: "Refunds",
        description: "Money refunded to customers.",
        requires: ["payu"],
        unlocks: ["Refund amount and rate", "Chargebacks, if your export includes them"],
      },
      {
        path: "/payments/gateway-fees",
        soon: true,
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
        soon: true,
        title: "Data Quality",
        description: "Missing, duplicate and invalid data found in your imports.",
        tool: true,
        noFilters: true,
        unlocks: ["Missing, duplicate and invalid values found in each import", "Rows that were skipped, and why", "Columns your exports don't carry yet"],
      },
      {
        path: "/data/reconciliation",
        soon: true,
        title: "Reconciliation",
        description: "Shopify orders against payments and shipments, with every gap shown rather than hidden.",
        requires: ["shopify"],
        requiresAny: ["prozo", "payu"],
        unlocks: ["Orders with no matching payment or shipment", "Counts that disagree across systems"],
      },
    ],
  },
  {
    path: "/reports",
    soon: true,
    title: "Reports",
    icon: FileText,
    description: "Export daily, marketing, product, inventory and RTO reports.",
    tool: true,
    unlocks: [
      "Ready-made daily, marketing, product, inventory and RTO reports",
      "Any period, downloaded as CSV or Excel",
      "Each report says which data is missing or incomplete",
    ],
  },
  {
    path: "/alerts",
    soon: true,
    title: "Alerts",
    icon: Bell,
    description: "Threshold-based alerts on revenue, spend, RTO, stock and more.",
    tool: true,
    noFilters: true,
    unlocks: [
      "Thresholds you set for revenue, ad spend, RTO rate and stock",
      "An alert in the app when one is crossed",
      "Plain wording about what changed, never a guess at why",
    ],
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
        path: "/settings/business",
        soon: true,
        title: "Business",
        description: "Your business name, currency, time zone and the month your financial year starts.",
        tool: true,
        noFilters: true,
        unlocks: [
          "Business name and currency",
          "Time zone, which decides where one day ends and the next begins",
          "Financial-year start month, for year-to-date and quarter ranges",
        ],
      },
      {
        path: "/settings/integrations",
        soon: true,
        title: "Integrations",
        description: "Connect Shopify, Meta Ads, Google Ads, Prozo and PayU directly, so data arrives without uploading files.",
        tool: true,
        noFilters: true,
        unlocks: [
          "Scheduled syncs instead of manual uploads",
          "Which accounts are connected and when each last synced",
          "Disconnect any time; what was already imported stays",
        ],
      },
      {
        path: "/settings/activity",
        soon: true,
        title: "Activity log",
        description: "Everything that changed, who did it and when: sign-ins, imports, rollbacks and changes to accounts and roles.",
        tool: true,
        noFilters: true,
        unlocks: ["Search and filter by person, action and date", "Sign-ins and failed attempts", "Download for an audit"],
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
