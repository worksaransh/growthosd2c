// What a cost rule can be about, in plain words, and the shapes the cost screens and services share. Pure: no database,
// so the screens and the tests can use it too.

export type CostTypeKey = "cogs" | "packaging" | "warehouse" | "other" | "shipping" | "reverse_shipping" | "cod_fee" | "payment_fee";
export type CostScopeKey = "global" | "sku" | "channel";
export type AmountTypeKey = "fixed" | "percentage";

export type CostTypeInfo = {
  key: CostTypeKey;
  label: string;
  /** The cost as a noun inside a sentence: "the product cost of PEN-1". */
  short: string;
  /** What a fixed amount is counted against. */
  per: "unit" | "order";
  /**
   * "always": counted on every order that stood.
   * "estimate": used for an order only when no imported report gives the real figure, and replaced by the real figure when one does.
   */
  use: "always" | "estimate";
  scopes: readonly CostScopeKey[];
  /** The two ways to enter it, worded for the form. */
  fixedLabel: string;
  percentLabel: string;
  help: string;
};

export const COST_TYPES: readonly CostTypeInfo[] = [
  {
    key: "cogs",
    label: "Product cost (COGS)",
    short: "product cost",
    per: "unit",
    use: "always",
    scopes: ["sku", "global"],
    fixedLabel: "₹ per unit",
    percentLabel: "% of what the unit sold for, after discount",
    help: "What each unit cost you to buy or make. A SKU's own cost is used first; a store-wide cost only for SKUs that have none, and it is shown as an estimate.",
  },
  {
    key: "packaging",
    label: "Packaging",
    short: "packaging cost",
    per: "order",
    use: "always",
    scopes: ["global", "channel"],
    fixedLabel: "₹ per order",
    percentLabel: "% of the order's value (items less discount)",
    help: "Boxes, tape, labels and inserts. Counted on every order that stood.",
  },
  {
    key: "warehouse",
    label: "Warehouse and handling",
    short: "warehouse and handling cost",
    per: "order",
    use: "always",
    scopes: ["global", "channel"],
    fixedLabel: "₹ per order",
    percentLabel: "% of the order's value (items less discount)",
    help: "Pick, pack and storage charges that aren't in the courier's bill. Counted on every order that stood.",
  },
  {
    key: "other",
    label: "Other cost per order",
    short: "other cost per order",
    per: "order",
    use: "always",
    scopes: ["global", "channel"],
    fixedLabel: "₹ per order",
    percentLabel: "% of the order's value (items less discount)",
    help: "Anything else that grows with orders, such as customer care or insurance. Counted on every order that stood.",
  },
  {
    key: "shipping",
    label: "Shipping (estimate)",
    short: "shipping estimate",
    per: "order",
    use: "estimate",
    scopes: ["global", "channel"],
    fixedLabel: "₹ per order",
    percentLabel: "% of the order's value (items less discount)",
    help: "Used for an order only while no courier report gives its real charge. Once a shipments report has the parcel's charge, that is used instead.",
  },
  {
    key: "reverse_shipping",
    label: "Return shipping (estimate)",
    short: "return shipping estimate",
    per: "order",
    use: "estimate",
    scopes: ["global", "channel"],
    fixedLabel: "₹ per returned order",
    percentLabel: "% of the order's value (items less discount)",
    help: "Added for an order that came back to you (RTO) when the courier report has no charge for it.",
  },
  {
    key: "cod_fee",
    label: "COD fee (estimate)",
    short: "COD fee estimate",
    per: "order",
    use: "estimate",
    scopes: ["global", "channel"],
    fixedLabel: "₹ per cash-on-delivery order",
    percentLabel: "% of the order total the customer owed",
    help: "For a cash-on-delivery order while no courier report gives its real charge, since the courier's COD fee is on its bill.",
  },
  {
    key: "payment_fee",
    label: "Payment gateway fee (estimate)",
    short: "payment fee estimate",
    per: "order",
    use: "estimate",
    scopes: ["global", "channel"],
    fixedLabel: "₹ per online payment",
    percentLabel: "% of the order total the customer paid",
    help: "For an order paid online while no gateway report gives its real fee. Enter the gateway's rate, without the GST on it.",
  },
];

export const COST_TYPE_KEYS: readonly CostTypeKey[] = COST_TYPES.map((type) => type.key);

export function costType(key: string): CostTypeInfo | undefined {
  return COST_TYPES.find((type) => type.key === key);
}

export const SCOPE_LABELS: Record<CostScopeKey, string> = {
  global: "Everything",
  sku: "One SKU",
  channel: "One sales channel",
};

/** A rule that holds "from the start" is stored as starting here, so it covers every order however old. */
export const COST_BASELINE = "2000-01-01";

/** One cost rule as the screens see it: dates as plain YYYY-MM-DD text, the value as a number. */
export type CostRuleRow = {
  id: string;
  costType: CostTypeKey;
  scope: CostScopeKey;
  scopeRef: string | null;
  amountType: AmountTypeKey;
  value: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  note: string | null;
  /** Created by a product-costs file rather than typed in. */
  imported: boolean;
};

/** One expense as the screens see it. */
export type ExpenseRow = {
  id: string;
  category: string;
  amount: number;
  date: string;
  endDate: string | null;
  recurrence: "once" | "monthly";
  isFixed: boolean;
  note: string | null;
};

/** What a rule says, in a few words: "₹62 per unit", "2.5% of the order's value". */
export function describeAmount(rule: Pick<CostRuleRow, "costType" | "amountType" | "value">): string {
  const info = costType(rule.costType);
  const value = Number.isInteger(rule.value) ? String(rule.value) : String(Number(rule.value.toFixed(4)));
  if (rule.amountType === "percentage") return `${value}%`;
  return `₹${value}${info ? ` ${info.fixedLabel.replace(/^₹ /, "")}` : ""}`;
}
