// Display formatting for business metrics. Indian digit grouping (₹12,84,560) and lakh/crore
// compact forms (₹12.8L) come from Intl, which handles the rounding boundaries correctly.

const LOCALE = "en-IN";

const rupees = new Intl.NumberFormat(LOCALE, { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const precise = new Intl.NumberFormat(LOCALE, { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const integers = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0 });
const compact = new Intl.NumberFormat(LOCALE, { notation: "compact", maximumFractionDigits: 1 });

export function formatInr(value: number): string {
  return rupees.format(value);
}

/** Rupees with the paise when there are any (₹62.50, ₹45,000): for costs, where rounding to the rupee would change the answer. */
export function formatInrPrecise(value: number): string {
  return precise.format(value);
}

export function formatInrCompact(value: number): string {
  return `${value < 0 ? "-" : ""}₹${compact.format(Math.abs(value))}`;
}

export function formatInteger(value: number): string {
  return integers.format(value);
}

/** Takes a fraction: 0.142 -> "14.2%". */
export function formatPercent(fraction: number, digits = 1): string {
  return `${(fraction * 100).toFixed(digits)}%`;
}

/** 2.96 -> "2.96x" (ROAS, MER). */
export function formatRatio(value: number, digits = 2): string {
  return `${value.toFixed(digits)}x`;
}

export type KpiUnit = "inr" | "integer" | "percent" | "ratio" | "days";

export function formatKpiValue(unit: KpiUnit, value: number): string {
  switch (unit) {
    case "inr":
      return formatInr(value);
    case "integer":
      return formatInteger(value);
    case "percent":
      return formatPercent(value);
    case "ratio":
      return formatRatio(value);
    case "days":
      return formatDays(value);
  }
}

/** 3.4 -> "3.4 days" (delivery time). */
export function formatDays(value: number, digits = 1): string {
  const text = value.toFixed(digits);
  return `${text} ${text === "1.0" || text === "1" ? "day" : "days"}`;
}

/** Whether a rising value is good news (revenue), bad news (CAC, RTO rate), or neither (spend). */
export type Polarity = "higher_is_better" | "lower_is_better" | "neutral";
export type DeltaTone = "good" | "bad" | "neutral";
export type Delta = { direction: "up" | "down" | "flat"; tone: DeltaTone; label: string };

const MINUS = "−";

function signed(value: number, text: string): string {
  return `${value > 0 ? "+" : value < 0 ? MINUS : ""}${text}`;
}

/**
 * Change versus the comparison period. Rates ("percent" unit) change in percentage points,
 * everything else in relative percent. Returns null when no honest change can be stated, e.g. a
 * relative change from a zero baseline, rather than inventing a number.
 */
export function computeDelta(unit: KpiUnit, current: number, previous: number, polarity: Polarity): Delta | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous)) return null;

  let change: number;
  let flatBelow: number;
  let text: (magnitude: number) => string;
  if (unit === "percent") {
    change = (current - previous) * 100;
    flatBelow = 0.05;
    text = (magnitude) => `${magnitude.toFixed(1)} pp`;
  } else {
    if (previous === 0) return null;
    change = ((current - previous) / Math.abs(previous)) * 100;
    flatBelow = 0.05;
    text = (magnitude) => `${magnitude.toFixed(1)}%`;
  }

  if (Math.abs(change) < flatBelow) return { direction: "flat", tone: "neutral", label: text(0) };

  const direction = change > 0 ? "up" : "down";
  const isGood = (direction === "up") === (polarity === "higher_is_better");
  const tone: DeltaTone = polarity === "neutral" ? "neutral" : isGood ? "good" : "bad";
  return { direction, tone, label: signed(change, text(Math.abs(change))) };
}
