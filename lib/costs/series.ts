// A cost that changes over time is a series of rules, one per stretch of days, for one thing: the cost of one SKU, say, or
// packaging for everything. The stretches never overlap, so "what applied on this day" always has one answer. This is
// the arithmetic that keeps it that way when someone says "from this date, the cost is X". Pure and small, so it can be
// tested on its own.
import { addDays } from "@/lib/date-range";
import type { AmountTypeKey, CostScopeKey, CostTypeKey } from "./types";

export type RuleFields = {
  costType: CostTypeKey;
  scope: CostScopeKey;
  scopeRef: string | null;
  amountType: AmountTypeKey;
  value: number;
  effectiveFrom: string;
  effectiveTo: string | null;
};

export type StoredRule = RuleFields & { id: string };

/** Which series a rule belongs to: the same cost type, for the same SKU or channel (or for everything). */
export const seriesKeyOf = (rule: Pick<RuleFields, "costType" | "scope" | "scopeRef">): string =>
  `${rule.costType}|${rule.scope}|${(rule.scopeRef ?? "").trim().toLowerCase()}`;

/** Amounts are stored to four decimals; compare them that way. */
const sameAmount = (a: { amountType: AmountTypeKey; value: number }, b: { amountType: AmountTypeKey; value: number }): boolean =>
  a.amountType === b.amountType && Math.round(a.value * 10_000) === Math.round(b.value * 10_000);

const covers = (rule: Pick<RuleFields, "effectiveFrom" | "effectiveTo">, day: string): boolean =>
  rule.effectiveFrom <= day && (rule.effectiveTo === null || rule.effectiveTo >= day);

/** The rule of the series that applied on `day`, if any. */
export function ruleOn<T extends Pick<RuleFields, "effectiveFrom" | "effectiveTo">>(series: readonly T[], day: string): T | null {
  return series.find((rule) => covers(rule, day)) ?? null;
}

export type SeriesPlan = {
  /** Existing rules to change. */
  updates: { id: string; data: Partial<Pick<RuleFields, "amountType" | "value" | "effectiveTo">> }[];
  /** A new rule to add, for the same cost type and scope as the series. */
  create: Pick<RuleFields, "amountType" | "value" | "effectiveFrom" | "effectiveTo"> | null;
};

/**
 * "From `from`, the cost is `next`": every day from `from` up to the start of the next stretch (or without end, when
 * there is none) gets that amount. Days before `from` are untouched, and so is anything from the next stretch on. A day
 * with no rule at all in that span is filled in. Returns what to write; it changes nothing itself.
 */
export function planSetFrom(series: readonly StoredRule[], from: string, next: { amountType: AmountTypeKey; value: number }): SeriesPlan {
  const sorted = [...series].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  const covering = sorted.find((rule) => covers(rule, from)) ?? null;
  const following = sorted.find((rule) => rule.effectiveFrom > from) ?? null;
  // The new amount runs up to the day before the next stretch, or goes on for good.
  const reach = following ? addDays(following.effectiveFrom, -1) : null;

  if (covering) {
    if (sameAmount(covering, next)) {
      // Already the cost on that day: at most the stretch is lengthened over a gap that followed it.
      return covering.effectiveTo === reach ? { updates: [], create: null } : { updates: [{ id: covering.id, data: { effectiveTo: reach } }], create: null };
    }
    if (covering.effectiveFrom === from) {
      // The stretch starts on that very day: correct it in place.
      return { updates: [{ id: covering.id, data: { amountType: next.amountType, value: next.value, effectiveTo: reach } }], create: null };
    }
    // A stretch that began earlier: it ends the day before, and the new amount starts.
    return {
      updates: [{ id: covering.id, data: { effectiveTo: addDays(from, -1) } }],
      create: { amountType: next.amountType, value: next.value, effectiveFrom: from, effectiveTo: reach },
    };
  }

  // Nothing applied on that day. If the stretch just before already holds this amount, carry it on instead of splitting.
  const before = sorted.find((rule) => rule.effectiveTo === addDays(from, -1));
  if (before && sameAmount(before, next)) return { updates: [{ id: before.id, data: { effectiveTo: reach } }], create: null };
  return { updates: [], create: { amountType: next.amountType, value: next.value, effectiveFrom: from, effectiveTo: reach } };
}

/** Whether a series is well formed: every stretch runs forwards and none overlaps another. For tests and sanity checks. */
export function isWellFormed(series: readonly Pick<RuleFields, "effectiveFrom" | "effectiveTo">[]): boolean {
  const sorted = [...series].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  for (let i = 0; i < sorted.length; i += 1) {
    const rule = sorted[i];
    if (rule.effectiveTo !== null && rule.effectiveTo < rule.effectiveFrom) return false;
    const next = sorted[i + 1];
    if (next && (rule.effectiveTo === null || rule.effectiveTo >= next.effectiveFrom)) return false;
  }
  return true;
}
