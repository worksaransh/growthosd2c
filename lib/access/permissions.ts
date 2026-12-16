// What a signed-in person may see and do. Pure and free of server imports, so the sidebar and the
// admin screens can use it in the browser too. Enforcement always happens again on the server.

export type PermissionGroup = "Dashboards" | "Data imports" | "Finance" | "Administration";

export type PermissionDef = {
  key: string;
  label: string;
  group: PermissionGroup;
  description: string;
};

export const PERMISSIONS = [
  { key: "view.revenue", label: "Revenue", group: "Dashboards", description: "Sales, discounts, refunds and net revenue." },
  { key: "view.orders", label: "Orders", group: "Dashboards", description: "Order volume and the order lifecycle." },
  { key: "view.customers", label: "Customers", group: "Dashboards", description: "New and returning customers, repeat purchase and lifetime value." },
  { key: "view.products", label: "Products", group: "Dashboards", description: "Units, revenue and stock by product and SKU." },
  { key: "view.marketing", label: "Marketing", group: "Dashboards", description: "Meta Ads, Google Ads, channel performance and attribution." },
  { key: "view.profitability", label: "Profitability", group: "Dashboards", description: "Contribution margin, product profitability and P&L. Shows costs and margins." },
  { key: "view.operations", label: "Operations", group: "Dashboards", description: "Shipping, delivery, RTO, NDR and returns." },
  { key: "view.inventory", label: "Inventory", group: "Dashboards", description: "Stock, SKU analysis, stock alerts and forecast." },
  { key: "view.payments", label: "Payments", group: "Dashboards", description: "Transactions, payment success, refunds and gateway fees." },
  { key: "view.data_quality", label: "Data quality", group: "Dashboards", description: "Data Quality and Reconciliation." },
  { key: "view.reports", label: "Reports", group: "Dashboards", description: "Report exports." },
  { key: "view.alerts", label: "Alerts", group: "Dashboards", description: "Threshold alerts on revenue, spend, RTO, stock and more." },
  {
    key: "import.shopify",
    label: "Shopify files",
    group: "Data imports",
    description: "Upload, confirm and roll back Shopify imports, and see their history.",
  },
  {
    key: "import.meta_ads",
    label: "Meta Ads files",
    group: "Data imports",
    description: "Upload, confirm and roll back Meta Ads imports, and see their history.",
  },
  {
    key: "import.google_ads",
    label: "Google Ads files",
    group: "Data imports",
    description: "Upload, confirm and roll back Google Ads imports, and see their history.",
  },
  {
    key: "import.prozo",
    label: "Courier files (Prozo, Shiprocket, Delhivery)",
    group: "Data imports",
    description: "Upload, confirm and roll back shipment imports from Prozo, Shiprocket or Delhivery, and see their history.",
  },
  {
    key: "import.payu",
    label: "PayU files",
    group: "Data imports",
    description: "Upload, confirm and roll back PayU imports, and see their history.",
  },
  {
    key: "import.other",
    label: "Other files",
    group: "Data imports",
    description: "Upload, confirm and roll back files from any other source, and see their history.",
  },
  {
    key: "work.leads",
    label: "Sales calls",
    group: "Dashboards",
    description: "The call list of people who left a cart: their names and phone numbers, and logging each call. Nothing else about the business.",
  },
  {
    key: "manage.alerts",
    label: "Alert thresholds",
    group: "Dashboards",
    description: "Set and remove the thresholds that raise alerts. Seeing an alert still needs Alerts and the dashboard it is about.",
  },
  {
    key: "manage.costs",
    label: "Costs and expenses",
    group: "Finance",
    description: "Edit product costs, cost rules and fixed expenses in Cost Master. Seeing the margins needs Profitability.",
  },
  {
    key: "admin.users",
    label: "Accounts and roles",
    group: "Administration",
    description: "Create accounts, change roles, disable accounts, reset passwords and create roles.",
  },
] as const satisfies readonly PermissionDef[];

export type PermissionKey = (typeof PERMISSIONS)[number]["key"];

export const PERMISSION_GROUPS: readonly PermissionGroup[] = ["Dashboards", "Data imports", "Finance", "Administration"];

export const ALL_PERMISSIONS: readonly PermissionKey[] = PERMISSIONS.map((permission) => permission.key);

const KNOWN = new Set<string>(ALL_PERMISSIONS);

export function isPermissionKey(value: unknown): value is PermissionKey {
  return typeof value === "string" && KNOWN.has(value);
}

export function permissionLabel(key: PermissionKey): string {
  return PERMISSIONS.find((permission) => permission.key === key)?.label ?? key;
}

/** Drops anything that isn't a known permission, e.g. a key a newer version of the app wrote. */
export function cleanPermissions(values: readonly unknown[]): PermissionKey[] {
  return [...new Set(values.filter(isPermissionKey))];
}

// ── Built-in roles ─────────────────────────────────────────────────────────────────────────────

export type BuiltInRole = {
  name: string;
  description: string;
  permissions: readonly PermissionKey[];
};

const VIEW_PERMISSIONS = ALL_PERMISSIONS.filter((key) => key.startsWith("view."));

/**
 * The seven roles every business starts with. Defined here rather than in the database so what they
 * can do ships with the code; the table only holds which accounts carry which role. To give someone a
 * different mix, create a custom role.
 */
export const BUILT_IN_ROLES: readonly BuiltInRole[] = [
  {
    name: "Owner",
    description: "Everything, including accounts and roles. Only an Owner can give or remove the Owner role.",
    permissions: ALL_PERMISSIONS,
  },
  {
    name: "Admin",
    description: "Every screen and every import, and can manage accounts and roles, except Owners.",
    permissions: ALL_PERMISSIONS,
  },
  {
    name: "Marketing",
    description: "Marketing, revenue, orders, customers, products, reports and alerts. Imports Meta Ads and Google Ads files.",
    permissions: [
      "view.revenue",
      "view.orders",
      "view.customers",
      "view.products",
      "view.marketing",
      "view.reports",
      "view.alerts",
      "import.meta_ads",
      "import.google_ads",
    ],
  },
  {
    name: "Operations",
    description: "Orders, products, shipping and delivery, inventory, data quality and alerts. Imports Prozo files.",
    permissions: ["view.orders", "view.products", "view.operations", "view.inventory", "view.data_quality", "view.alerts", "import.prozo"],
  },
  {
    name: "Warehouse",
    description: "Products, shipping and delivery, and inventory. Imports Prozo files.",
    permissions: ["view.products", "view.operations", "view.inventory", "import.prozo"],
  },
  {
    name: "Finance",
    description: "Revenue, orders, payments, profitability, reports and data quality. Edits costs and expenses. Imports PayU files.",
    permissions: ["view.revenue", "view.orders", "view.payments", "view.profitability", "view.reports", "view.data_quality", "import.payu", "manage.costs"],
  },
  {
    name: "Sales",
    description: "The Sales calls list only: people who left a cart, to call and convert. Sees no revenue, costs or other dashboards.",
    permissions: ["work.leads"],
  },
  {
    name: "Analyst",
    description: "Every dashboard, read only. Can't import files or manage accounts.",
    permissions: VIEW_PERMISSIONS,
  },
];

export const OWNER_ROLE = "Owner";

export function builtInRole(name: string): BuiltInRole | undefined {
  return BUILT_IN_ROLES.find((role) => role.name === name);
}

export function isBuiltInRoleName(name: string): boolean {
  const wanted = name.trim().toLowerCase();
  return BUILT_IN_ROLES.some((role) => role.name.toLowerCase() === wanted);
}

// ── Resolving what a person can do ─────────────────────────────────────────────────────────────

export type CustomRole = { name: string; permissions: readonly string[] };

/** The union of everything the given roles allow. Built-in roles come from code, others from `customRoles`. */
export function resolvePermissions(roleNames: readonly string[], customRoles: readonly CustomRole[] = []): Set<PermissionKey> {
  const granted = new Set<PermissionKey>();
  for (const name of roleNames) {
    const builtIn = builtInRole(name);
    if (builtIn) {
      for (const key of builtIn.permissions) granted.add(key);
      continue;
    }
    const custom = customRoles.find((role) => role.name === name);
    for (const key of cleanPermissions(custom?.permissions ?? [])) granted.add(key);
  }
  return granted;
}

export function isOwner(roleNames: readonly string[]): boolean {
  return roleNames.includes(OWNER_ROLE);
}

/** One permission, or a screen that any one of several unlocks. `undefined` means everyone signed in. */
export type Access = PermissionKey | { anyOf: readonly PermissionKey[] };

export function hasAccess(granted: ReadonlySet<PermissionKey>, access: Access | undefined): boolean {
  if (access === undefined) return true;
  if (typeof access === "string") return granted.has(access);
  return access.anyOf.some((key) => granted.has(key));
}

// ── Imports are granted per source ─────────────────────────────────────────────────────────────

const IMPORT_PERMISSION: Record<string, PermissionKey> = {
  shopify: "import.shopify",
  meta_ads: "import.meta_ads",
  google_ads: "import.google_ads",
  prozo: "import.prozo",
  // Every courier's parcels are one kind of file, so one permission covers them all.
  shiprocket: "import.prozo",
  delhivery: "import.prozo",
  payu: "import.payu",
  custom: "import.other",
};

export const ANY_IMPORT: Access = { anyOf: Object.values(IMPORT_PERMISSION) };

export function canImportSource(granted: ReadonlySet<PermissionKey>, source: string): boolean {
  const key = IMPORT_PERMISSION[source];
  return key !== undefined && granted.has(key);
}

/** The import sources (as the import engine names them) these permissions cover. */
export function importableSources(granted: ReadonlySet<PermissionKey>): string[] {
  return Object.keys(IMPORT_PERMISSION).filter((source) => canImportSource(granted, source));
}
