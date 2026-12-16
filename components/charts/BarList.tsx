import { maxOf, shareOf } from "./extent";

export type Bar = { label: string; value: number; detail?: string };

/**
 * A ranked list with a bar behind each row, for splits (by payment type, by state, by product). The value and
 * its share are written out in text, so the bar is decoration rather than the only way to read the number.
 */
export function BarList({
  label,
  bars,
  format,
  showShare = true,
  max: fixedMax,
  total: whole,
}: {
  label: string;
  bars: Bar[];
  format: (value: number) => string;
  /** Write each row's share of the total next to it. Off for rates, whose shares of a total mean nothing. */
  showShare?: boolean;
  /** What a full bar stands for (1 for a rate); by default the biggest row. */
  max?: number;
  /**
   * What the shares are shares of. A list that shows only the top few (top 8 states, top 8 products) must pass the real total of ALL of them here:
   * without it the shown rows are taken as the whole and add up to 100%, which they don't.
   */
  total?: number;
}) {
  const max = fixedMax ?? maxOf(bars.map((bar) => bar.value), 0);
  const values = bars.map((bar) => bar.value);
  if (bars.length === 0) return <p className="text-sm text-muted">Nothing in this period.</p>;

  return (
    <ul aria-label={label} className="flex flex-col gap-2.5">
      {bars.map((bar) => {
        const share = shareOf(bar.value, values, whole);
        return (
          <li key={bar.label} className="text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate" title={bar.label}>
                {bar.label}
              </span>
              <span className="shrink-0 tabular-nums">
                {format(bar.value)}
                {showShare && <span className="ml-1 text-xs text-muted">{(share * 100).toFixed(share < 0.1 ? 1 : 0)}%</span>}
              </span>
            </div>
            <div aria-hidden className="mt-1 h-1.5 overflow-hidden rounded-full bg-line">
              <div className="h-full rounded-full bg-accent" style={{ width: `${max > 0 ? Math.max(2, (bar.value / max) * 100) : 0}%` }} />
            </div>
            {bar.detail && <p className="mt-0.5 text-xs text-muted">{bar.detail}</p>}
          </li>
        );
      })}
    </ul>
  );
}
