// Which permission opens which screen, in one table so it can be read and tested as a whole.
// Pure and browser-safe: the sidebar uses it to hide links, and every page and API route checks again
// on the server. A path with no rule is treated as admin-only, so a screen added to the navigation
// without a rule here is hidden from everyone else until someone decides who should see it.
import { ANY_IMPORT, hasAccess, type Access, type PermissionKey } from "./permissions";

const ACCESS_RULES: readonly { prefix: string; access: Access }[] = [
  { prefix: "/ask", access: { anyOf: ["view.revenue", "view.marketing"] } },
  { prefix: "/revenue", access: "view.revenue" },
  { prefix: "/orders", access: "view.orders" },
  { prefix: "/customers", access: "view.customers" },
  { prefix: "/products", access: "view.products" },
  { prefix: "/sales", access: "work.leads" },
  { prefix: "/marketing", access: "view.marketing" },
  { prefix: "/profitability", access: "view.profitability" },
  { prefix: "/operations", access: "view.operations" },
  { prefix: "/inventory", access: "view.inventory" },
  { prefix: "/payments", access: "view.payments" },
  { prefix: "/data/import-center", access: ANY_IMPORT },
  { prefix: "/data/import-history", access: ANY_IMPORT },
  { prefix: "/data/data-quality", access: "view.data_quality" },
  { prefix: "/data/reconciliation", access: "view.data_quality" },
  { prefix: "/data/source-check", access: "view.data_quality" },
  { prefix: "/reports", access: "view.reports" },
  { prefix: "/alerts", access: "view.alerts" },
  { prefix: "/settings", access: "admin.users" },
];

export const ALL_BRANDS = "/all-brands";
const FALLBACK: Access = "admin.users";

function ruleFor(path: string) {
  return ACCESS_RULES.find((rule) => path === rule.prefix || path.startsWith(`${rule.prefix}/`));
}

/** Whether a rule was written for this path (as opposed to falling back to admin-only). */
export function hasExplicitRule(path: string): boolean {
  return path === "/" || path === ALL_BRANDS || ruleFor(path) !== undefined;
}

/** What opens this path. The Overview (`/`) is open to everyone signed in, so it has no requirement. */
export function accessFor(path: string): Access | undefined {
  // The All brands screen is open to everyone signed in; it shows each brand only as far as the person's role in THAT brand allows.
  if (path === "/" || path === ALL_BRANDS) return undefined;
  return ruleFor(path)?.access ?? FALLBACK;
}

export function canOpen(granted: ReadonlySet<PermissionKey>, path: string): boolean {
  return hasAccess(granted, accessFor(path));
}
