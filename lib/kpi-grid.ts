// How many tiles sit in a row, chosen from how many there are so a row never ends in one lonely tile
// (5 tiles were 5+0 wide but 4+1 on a laptop, 7 were 5+2). Written out in full so Tailwind can see each class.
const BASE = "grid grid-cols-1 gap-3 min-[480px]:grid-cols-2";

export function kpiGridClass(count: number): string {
  if (count === 3 || count === 6 || count === 9) return `${BASE} md:grid-cols-3`;
  if (count === 5) return `${BASE} md:grid-cols-3 xl:grid-cols-5`;
  if (count === 4 || count === 8) return `${BASE} xl:grid-cols-4`;
  return `${BASE} md:grid-cols-3 xl:grid-cols-4`;
}

/** Tiles left alone on the last row at a given width: used by the tests to hold the rule above. */
export function lastRowOrphans(count: number, columns: number): number {
  const rest = count % columns;
  return rest === 1 ? 1 : 0;
}
