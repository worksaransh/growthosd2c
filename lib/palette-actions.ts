// Things the search box can do, not just open: each one lands on the screen where the job is done. A person only sees an action
// whose screen they may open (the same rule the sidebar uses), so the box never offers a door that is locked.
import type { PermissionKey } from "./access/permissions";
import { canOpen } from "./access/routes";

export type PaletteAction = { id: string; title: string; hint: string; path: string; words: string };

const ACTIONS: readonly PaletteAction[] = [
  { id: "import", title: "Import data", hint: "Upload a Shopify, Meta, Google, Prozo or PayU file", path: "/data/import-center", words: "upload file csv excel add orders" },
  { id: "cost", title: "Add or change a cost", hint: "Product costs, shipping and fixed expenses", path: "/profitability/cost-master", words: "cogs expense price margin" },
  { id: "call-cod", title: "Start confirming COD orders", hint: "Open the call desk, riskiest order first", path: "/sales/cod-confirm", words: "call phone confirm cash delivery rto" },
  { id: "call-carts", title: "Call people who left a cart", hint: "The abandoned-cart call list", path: "/sales/calls", words: "leads abandoned carts phone" },
  { id: "report", title: "Download or schedule a report", hint: "Excel workbooks of your figures", path: "/reports", words: "export excel email schedule" },
  { id: "alerts", title: "Review open alerts", hint: "What is outside its limit right now", path: "/alerts", words: "threshold warning problem" },
  { id: "user", title: "Add a team member", hint: "Create an account and give a role", path: "/settings/users", words: "invite person account role" },
  { id: "connect", title: "Connect a platform", hint: "Shopify, Meta Ads and more, with an API key", path: "/settings/connections", words: "api key sync token integration" },
  { id: "password", title: "Change my password", hint: "Your own account", path: "/account/password", words: "security sign in" },
  { id: "two-step", title: "Set up two-step sign-in", hint: "Use an authenticator app", path: "/account/two-step", words: "security code authenticator 2fa" },
];

/** The actions this person may use. */
export function actionsFor(permissions: readonly PermissionKey[]): PaletteAction[] {
  const granted = new Set(permissions);
  // Account screens are open to anyone signed in; everything else follows the screen's own rule.
  return ACTIONS.filter((action) => action.path.startsWith("/account/") || canOpen(granted, action.path));
}

export function actionMatches(action: PaletteAction, query: string): boolean {
  const hay = `${action.title} ${action.hint} ${action.words}`.toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((word) => hay.includes(word));
}
