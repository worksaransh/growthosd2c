// The alerts the app can raise. Each one is a threshold on a figure a screen already shows, checked over the latest stretch of days the
// imported files cover (not "today", which the files may not reach). Pure: the catalog, the check that a figure has crossed its
// threshold, what a threshold may be and the wording of an alert live here, so they are tested without a database and the screens,
// the checks and the downloads all say the same thing.
import type { Access } from "@/lib/access/permissions";
import { formatDate, formatRange, type DateRange } from "@/lib/date-range";
import { formatDays, formatInr, formatPercent, formatRatio, type KpiUnit } from "@/lib/format";

export type RuleKey =
  | "net_revenue_fall_pct"
  | "cancellation_rate_max_pct"
  | "ad_spend_rise_pct"
  | "mer_min"
  | "cac_max"
  | "rto_rate_max_pct"
  | "payment_success_min_pct"
  | "gateway_fee_rate_max_pct"
  | "contribution_margin_min_pct"
  | "low_stock_days_min"
  | "overstock_days_max"
  | "data_age_max_days";

/** How a figure is judged against its threshold. */
export type Bound = "below" | "above" | "falls_by" | "rises_by" | "older_than";
/** What the threshold is written in. A percent threshold is typed as a percent (25 means 25%). */
export type ThresholdUnit = "percent" | "ratio" | "inr" | "days";
/** Which screen's figures the rule reads (the same loaders the screens use, so an alert agrees with the screen it points at). */
export type MeasureSource = "sales" | "blended" | "shipments" | "payments" | "profit" | "inventory" | "freshness";
export type Severity = "info" | "warning" | "critical";

export type RuleDef = {
  key: RuleKey;
  /** The row's label, finished by the threshold: "Payment success rate falls below" + 90%. */
  title: string;
  /** The figure's name inside a sentence. */
  subject: string;
  bound: Bound;
  unit: ThresholdUnit;
  /** The window: the latest this many days the files cover. 0 for a rule about when a file last arrived. */
  days: number;
  source: MeasureSource;
  /** The key of the tile the screen shows this figure on, and the unit that tile's value is in (a percent tile holds a fraction). */
  tile: string;
  tileUnit: KpiUnit;
  /** What a person needs to be able to see (and set) this alert: the dashboard the figure is on. */
  access: Access;
  severity: Severity;
  /** The screen that shows the figure. */
  href: string;
  min: number;
  max: number;
  integer?: boolean;
  /** Shown in the empty box. A hint of the kind of number, not a recommendation. */
  example: string;
  help: string;
};

const WEEK = "latest 7 days";

export const RULES: readonly RuleDef[] = [
  {
    key: "net_revenue_fall_pct",
    title: "Net revenue falls by more than",
    subject: "Net revenue",
    bound: "falls_by",
    unit: "percent",
    days: 7,
    source: "sales",
    tile: "net_revenue",
    tileUnit: "inr",
    access: "view.revenue",
    severity: "critical",
    href: "/revenue",
    min: 1,
    max: 100,
    example: "25",
    help: `Net revenue over the ${WEEK} of orders, against the 7 days before them.`,
  },
  {
    key: "cancellation_rate_max_pct",
    title: "Cancellation rate goes above",
    subject: "Cancellation rate",
    bound: "above",
    unit: "percent",
    days: 7,
    source: "sales",
    tile: "cancellation_rate",
    tileUnit: "percent",
    access: "view.orders",
    severity: "warning",
    href: "/orders",
    min: 1,
    max: 100,
    example: "8",
    help: `Orders cancelled as a share of orders placed, over the ${WEEK} of orders.`,
  },
  {
    key: "ad_spend_rise_pct",
    title: "Ad spend rises by more than",
    subject: "Ad spend",
    bound: "rises_by",
    unit: "percent",
    days: 7,
    source: "blended",
    tile: "ad_spend",
    tileUnit: "inr",
    access: "view.marketing",
    severity: "warning",
    href: "/marketing/channel-performance",
    min: 1,
    max: 1000,
    example: "30",
    help: "Meta and Google spend together over the latest 7 days both reports cover, against the 7 days before them.",
  },
  {
    key: "mer_min",
    title: "Marketing efficiency (MER) falls below",
    subject: "MER",
    bound: "below",
    unit: "ratio",
    days: 7,
    source: "blended",
    tile: "mer",
    tileUnit: "ratio",
    access: "view.marketing",
    severity: "warning",
    href: "/marketing/channel-performance",
    min: 0.1,
    max: 100,
    example: "2.5",
    help: "Shopify net revenue divided by ad spend, over the latest 7 days both the orders and the ad reports cover.",
  },
  {
    key: "cac_max",
    title: "Customer acquisition cost (CAC) goes above",
    subject: "CAC",
    bound: "above",
    unit: "inr",
    days: 30,
    source: "blended",
    tile: "cac",
    tileUnit: "inr",
    access: "view.marketing",
    severity: "warning",
    href: "/marketing/channel-performance",
    min: 1,
    max: 1000000,
    example: "900",
    help: "Ad spend divided by first-time customers, over the latest 30 days both the orders and the ad reports cover.",
  },
  {
    key: "rto_rate_max_pct",
    title: "RTO rate goes above",
    subject: "RTO rate",
    bound: "above",
    unit: "percent",
    days: 30,
    source: "shipments",
    tile: "rto_rate",
    tileUnit: "percent",
    access: "view.operations",
    severity: "warning",
    href: "/operations/rto",
    min: 1,
    max: 100,
    example: "15",
    help: "Parcels returned to origin as a share of parcels whose journey has ended, over the latest 30 days of pickups.",
  },
  {
    key: "payment_success_min_pct",
    title: "Payment success rate falls below",
    subject: "Payment success rate",
    bound: "below",
    unit: "percent",
    days: 7,
    source: "payments",
    tile: "success_rate",
    tileUnit: "percent",
    access: "view.payments",
    severity: "critical",
    href: "/payments/payment-success",
    min: 1,
    max: 100,
    example: "90",
    help: "Successful payments as a share of attempts that succeeded, failed or were backed out of, over the latest 7 days of payments.",
  },
  {
    key: "gateway_fee_rate_max_pct",
    title: "Gateway fee rate goes above",
    subject: "Gateway fee rate",
    bound: "above",
    unit: "percent",
    days: 30,
    source: "payments",
    tile: "fee_rate",
    tileUnit: "percent",
    access: "view.payments",
    severity: "warning",
    href: "/payments/gateway-fees",
    min: 0.1,
    max: 100,
    example: "2.5",
    help: "Gateway fees with GST as a share of what was collected, over the latest 30 days of payments.",
  },
  {
    key: "contribution_margin_min_pct",
    title: "Contribution margin falls below",
    subject: "Contribution margin",
    bound: "below",
    unit: "percent",
    days: 30,
    source: "profit",
    tile: "margin",
    tileUnit: "percent",
    access: "view.profitability",
    severity: "critical",
    href: "/profitability/contribution-margin",
    min: 0,
    max: 100,
    example: "20",
    help: "What orders contribute after product, shipping, fee and marketing costs, as a share of revenue kept, over the latest 30 days of orders. Checked only when every cost is known.",
  },
  {
    key: "low_stock_days_min",
    title: "A SKU's stock covers fewer than this many days of sales",
    subject: "Lowest stock cover",
    bound: "below",
    unit: "days",
    days: 30,
    source: "inventory",
    tile: "lowest_cover",
    tileUnit: "days",
    access: "view.inventory",
    severity: "warning",
    href: "/inventory/stock-alerts",
    min: 1,
    max: 365,
    integer: true,
    example: "14",
    help: "The fewest days of stock any SKU has: what can be sold ÷ its daily sales over the latest 30 days of orders. A SKU that sells and is out of stock counts as 0. The Stock Alerts screen lists the SKUs.",
  },
  {
    key: "overstock_days_max",
    title: "A SKU's stock covers more than this many days of sales",
    subject: "Most stock cover",
    bound: "above",
    unit: "days",
    days: 30,
    source: "inventory",
    tile: "highest_cover",
    tileUnit: "days",
    access: "view.inventory",
    severity: "info",
    href: "/inventory/stock-alerts",
    min: 1,
    max: 3650,
    integer: true,
    example: "120",
    help: "The most days of stock any SKU has, among SKUs in stock that sold in the latest 30 days of orders. Stock that hasn't sold at all is listed separately on Stock Alerts.",
  },
  {
    key: "data_age_max_days",
    title: "A source's latest file is more than this many days old",
    subject: "Data age",
    bound: "older_than",
    unit: "days",
    days: 0,
    source: "freshness",
    tile: "age",
    tileUnit: "days",
    access: "view.alerts",
    severity: "warning",
    href: "/data/import-history",
    min: 1,
    max: 365,
    integer: true,
    example: "7",
    help: "Days between today and the last day each of Shopify, Meta Ads, Google Ads, Prozo and PayU has figures for, and the day of the latest stock count. Every screen is only as current as its last file.",
  },
];

const BY_KEY = new Map<string, RuleDef>(RULES.map((rule) => [rule.key, rule]));

export const ruleByKey = (key: string): RuleDef | undefined => BY_KEY.get(key);
export const isRuleKey = (key: unknown): key is RuleKey => typeof key === "string" && BY_KEY.has(key);

// ── What a threshold may be ────────────────────────────────────────────────────────────────────

export type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

/** Reads what was typed into a threshold box: a number (commas allowed) inside the rule's range, kept to the precision it is shown in. */
export function checkThreshold(def: RuleDef, raw: unknown): Checked<number> {
  const typed = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw.trim().replace(/,/g, "") : "";
  const bad = (): Checked<number> => ({ ok: false, error: `Enter a ${def.integer ? "whole " : ""}number from ${limitText(def, def.min)} to ${limitText(def, def.max)} for "${def.title}".` });
  if (typed === "" || !/^-?\d+(\.\d+)?$/.test(typed)) return bad();
  const number = Number(typed);
  if (!Number.isFinite(number) || number < def.min || number > def.max) return bad();
  if (def.integer && !Number.isInteger(number)) return bad();
  return { ok: true, value: Math.round(number * 100) / 100 };
}

function limitText(def: RuleDef, value: number): string {
  return def.unit === "percent" ? `${trim(value)}%` : def.unit === "inr" ? formatInr(value) : def.unit === "days" ? `${trim(value)}` : trim(value);
}

/** 25 -> "25", 2.5 -> "2.5", 2.50 -> "2.5". */
const trim = (value: number): string => String(Math.round(value * 100) / 100);

// ── Has the figure crossed its threshold? ──────────────────────────────────────────────────────

export type Figures = { value: number | null; previous: number | null };

/** The figure in the threshold's own unit: the rate as a percent, the change against the earlier period as a percent, the days as days. Null when it can't be stated. */
export function compared(def: RuleDef, figures: Figures): number | null {
  const { value, previous } = figures;
  if (value === null || !Number.isFinite(value)) return null;
  switch (def.bound) {
    case "falls_by":
    case "rises_by": {
      // A change from nothing, or against a period that can't be compared, is not a percentage of anything.
      if (previous === null || !Number.isFinite(previous) || previous <= 0) return null;
      const percent = ((value - previous) / previous) * 100;
      return def.bound === "falls_by" ? -percent : percent;
    }
    case "below":
    case "above":
      return def.tileUnit === "percent" ? value * 100 : value;
    case "older_than":
      return value;
  }
}

/** Rounds to what is displayed (a percent to a tenth, a ratio to a hundredth, rupees and days to a whole number), so the wording and the decision can't disagree. */
export function shownPrecision(def: RuleDef, value: number): number {
  const digits = def.unit === "ratio" ? 2 : def.unit === "percent" ? 1 : 0;
  const scale = 10 ** digits;
  return Math.round((value + Number.EPSILON) * scale) / scale;
}

/** Whether the figure has crossed the threshold. "Below" crosses under it; every other kind crosses over it ("more than"). */
export function isCrossed(def: RuleDef, figure: number, threshold: number): boolean {
  const shown = shownPrecision(def, figure);
  return def.bound === "below" ? shown < threshold : shown > threshold;
}

// ── Wording ────────────────────────────────────────────────────────────────────────────────────

/** A threshold or a figure as it reads on screen. */
export function amountText(def: RuleDef, value: number): string {
  switch (def.unit) {
    case "percent":
      return `${trim(value)}%`;
    case "ratio":
      return formatRatio(value);
    case "inr":
      return formatInr(value);
    case "days":
      return `${trim(value)} ${value === 1 ? "day" : "days"}`;
  }
}

/** The figure itself, in the unit of the tile that shows it (a percent tile holds a fraction: 0.142 reads 14.2%). */
export function figureText(def: RuleDef, value: number): string {
  switch (def.tileUnit) {
    case "percent":
      return formatPercent(value);
    case "ratio":
      return formatRatio(value);
    case "inr":
      return formatInr(value);
    case "days":
      return formatDays(value, 0);
    case "integer":
      return String(Math.round(value));
  }
}

/** The threshold as the end of a sentence: "a fall of more than 25%", "below 90%". */
export function thresholdText(def: RuleDef, threshold: number): string {
  const amount = amountText(def, threshold);
  switch (def.bound) {
    case "falls_by":
      return `a fall of more than ${amount}`;
    case "rises_by":
      return `a rise of more than ${amount}`;
    case "below":
      return `below ${amount}`;
    case "above":
      return `above ${amount}`;
    case "older_than":
      return `more than ${amount}`;
  }
}

export type MessageInput = {
  threshold: number;
  /** The figure compared (see `compared`). */
  figure: number;
  value: number;
  previous: number | null;
  window: DateRange | null;
  compare: DateRange | null;
  /** What a rule about several things is about now ("Meta Ads"). */
  entityLabel?: string | null;
  /** The things behind a figure that is the lowest or highest of many (SKUs), the most extreme first. */
  items?: { label: string; value: number }[];
};

/** What an alert says: what was measured, over which days, what it came to and what the threshold is. It states, and never guesses at a cause. */
export function alertMessage(def: RuleDef, input: MessageInput): string {
  const { threshold, figure, value, previous, window, compare, entityLabel, items } = input;
  if (def.bound === "older_than") {
    const last = window ? formatDate(window.to) : "an unknown day";
    return `${entityLabel ?? "A source"}: the latest day imported is ${last}, ${amountText(def, figure)} ago. Your threshold is ${thresholdText(def, threshold)}.`;
  }
  const days = window ? formatRange(window) : "the latest days";
  if (def.bound === "falls_by" || def.bound === "rises_by") {
    const direction = def.bound === "falls_by" ? "lower" : "higher";
    const against = compare && previous !== null ? ` (${formatRange(compare)}: ${figureText(def, previous)})` : "";
    return `${def.subject} for ${days} was ${figureText(def, value)}, ${shownPrecision(def, figure).toFixed(1)}% ${direction} than the ${def.days} days before${against}. Your threshold is ${thresholdText(def, threshold)}.`;
  }
  return `${def.subject} for ${days} was ${figureText(def, value)}, ${def.bound === "below" ? "below" : "above"} your threshold of ${amountText(def, threshold)}.${itemsText(def, items, threshold)}`;
}

/** "PEN-1 (3 days) and 2 other SKUs are below it.": which things cross the threshold, the most extreme first. */
function itemsText(def: RuleDef, items: MessageInput["items"], threshold: number): string {
  if (!items || items.length === 0) return "";
  const crossing = items.filter((item) => isCrossed(def, def.unit === "percent" ? item.value * 100 : item.value, threshold));
  if (crossing.length === 0) return "";
  const others = crossing.length - 1;
  const subject = `${crossing[0].label} (${figureText(def, crossing[0].value)})${others > 0 ? ` and ${others} other SKU${others === 1 ? "" : "s"}` : ""}`;
  return ` ${subject} ${others > 0 ? "are" : "is"} ${def.bound === "below" ? "below" : "above"} it.`;
}

/** What a closed alert says when the figure has come back inside its threshold. */
export function backWithinText(def: RuleDef, input: Pick<MessageInput, "figure" | "value" | "window" | "entityLabel">): string {
  if (def.bound === "older_than") {
    const last = input.window ? formatDate(input.window.to) : "an unknown day";
    return `${input.entityLabel ?? "A source"}: the latest day imported is ${last}, ${amountText(def, input.figure)} ago, back within your threshold.`;
  }
  const days = input.window ? formatRange(input.window) : "the latest days";
  return `${def.subject} for ${days} was ${figureText(def, input.value)}, back within your threshold.`;
}
