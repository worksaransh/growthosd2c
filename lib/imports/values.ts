// Parsing of individual cell values as they appear in business exports.

const CURRENCY_PREFIX = /^(?:₹|rs\.?|inr|\$|usd|us\$|€|eur|£|gbp)\s*/i;
const CURRENCY_SUFFIX = /\s*(?:inr|rs\.?|usd|eur|gbp)$/i;
// Plain digits, Western grouping (1,234,567) or Indian grouping (12,34,567), optional decimals.
// "1,23" or "12,5" fail on purpose: a comma followed by one or two digits is almost certainly a
// decimal comma, and silently reading it as a thousands separator would make the number 10x or 100x wrong.
const NUMBER_SHAPE = /^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d+)?$/;
const NUMBER_FRACTION_ONLY = /^\.\d+$/;

export function isBlank(value: string | null | undefined): boolean {
  return value == null || value.trim() === "";
}

/** True when the text carries a currency marker (₹, Rs, INR, $, ...). */
export function hasCurrencyMarker(raw: string): boolean {
  const text = raw.trim();
  return CURRENCY_PREFIX.test(text) || CURRENCY_SUFFIX.test(text);
}

/**
 * Parses numbers as exports write them: "1,23,456.78", "₹ 1,200", "(450.00)" for negatives,
 * "-12", "INR 99". Returns null when the text isn't unambiguously a number.
 */
export function parseNumber(raw: string): number | null {
  let text = raw.replace(/ /g, " ").trim();
  if (text === "") return null;

  let negative = false;
  if (text.startsWith("(") && text.endsWith(")")) {
    negative = true;
    text = text.slice(1, -1).trim();
  }

  text = text.replace(CURRENCY_PREFIX, "").replace(CURRENCY_SUFFIX, "").trim();
  if (text.startsWith("-")) {
    negative = !negative;
    text = text.slice(1).trim();
  } else if (text.startsWith("+")) {
    text = text.slice(1).trim();
  }

  // Currency can also sit between the sign and the digits ("-₹5").
  text = text.replace(CURRENCY_PREFIX, "").trim();

  if (!NUMBER_SHAPE.test(text) && !NUMBER_FRACTION_ONLY.test(text)) return null;
  const value = Number(text.replace(/,/g, ""));
  if (!Number.isFinite(value)) return null;
  return negative ? -value : value;
}

/** "12.5%" -> 0.125. Without a % sign the number is returned as written. */
export function parsePercent(raw: string): number | null {
  const text = raw.trim();
  if (text.endsWith("%")) {
    const value = parseNumber(text.slice(0, -1));
    return value === null ? null : value / 100;
  }
  return parseNumber(text);
}

const TRUE_WORDS = new Set(["true", "yes", "y", "1"]);
const FALSE_WORDS = new Set(["false", "no", "n", "0"]);

export function parseBoolean(raw: string): boolean | null {
  const text = raw.trim().toLowerCase();
  if (TRUE_WORDS.has(text)) return true;
  if (FALSE_WORDS.has(text)) return false;
  return null;
}
