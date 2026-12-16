// The biggest and smallest of a list of numbers. `Math.max(...list)` passes every number as an argument and throws "Maximum call stack size exceeded" past
// about a hundred thousand of them, which a chart of years of days could reach; these walk the list instead.

export function maxOf(values: readonly number[], floor = -Infinity): number {
  let max = floor;
  for (const value of values) if (value > max) max = value;
  return max;
}

export function minOf(values: readonly number[], ceiling = Infinity): number {
  let min = ceiling;
  for (const value of values) if (value < min) min = value;
  return min;
}

/**
 * What share of a whole a value is, 0 to 1. The whole is the real total of everything (all states, all products), passed in when the list shows
 * only the top few: a top-8 list's rows must not add up to 100% of themselves. Without a whole, the shown rows are taken as the whole.
 */
export function shareOf(value: number, shown: readonly number[], whole?: number): number {
  const total = whole !== undefined ? whole : shown.reduce((sum, item) => sum + Math.max(0, item), 0);
  return total > 0 ? Math.max(0, value) / total : 0;
}
