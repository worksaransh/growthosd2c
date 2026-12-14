// Value tiers for the call list. Pure, so screens and the board can use them without the database.
export type Tier = "high" | "mid" | "low";
export const TIER_LABEL: Record<Tier, string> = { high: "Big carts", mid: "Medium carts", low: "Small carts" };
export type TierCuts = { high: number; mid: number };

/** The top fifth of carts by value are big, the next three tenths medium, the rest small: worked out from this list, so it fits any brand's basket size. */
export function tierCuts(values: readonly number[]): TierCuts {
  if (values.length === 0) return { high: Infinity, mid: Infinity };
  const sorted = [...values].sort((a, b) => b - a);
  const at = (share: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * share) - 1))];
  return { high: at(0.2), mid: at(0.5) };
}
export const tierFor = (value: number, cuts: TierCuts): Tier => (value >= cuts.high ? "high" : value >= cuts.mid ? "mid" : "low");

