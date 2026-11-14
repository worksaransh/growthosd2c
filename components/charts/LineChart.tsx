import { formatDay } from "@/features/imports/format";
import { maxOf, minOf } from "./extent";

/** `y` is null for a day no imported file covers: no data, which is not the same as zero, and is drawn as a gap. */
export type Point = { x: string; y: number | null };

type Props = {
  /** What the chart shows, for screen readers and as the chart's title. */
  label: string;
  points: Point[];
  /** The previous period, drawn dashed behind the line. Matched to `points` by position, not by date. */
  compare?: Point[];
  format: (value: number) => string;
  height?: number;
};

const WIDTH = 720;
const PAD = { top: 12, right: 12, bottom: 24, left: 56 };

/** A nice round upper bound for the axis, so ticks land on tidy numbers. */
function niceMax(max: number): number {
  if (max <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(max));
  const scaled = max / magnitude;
  return (scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10) * magnitude;
}

const known = (series: readonly Point[]): number[] => series.flatMap((p) => (p.y === null ? [] : [p.y]));

/** Runs of consecutive days that have a value (index ranges), so a gap breaks the line instead of being drawn as zero. */
export function runsOf(series: readonly Point[]): { from: number; to: number }[] {
  const runs: { from: number; to: number }[] = [];
  series.forEach((p, i) => {
    if (p.y === null) return;
    const last = runs[runs.length - 1];
    if (last && last.to === i - 1) last.to = i;
    else runs.push({ from: i, to: i });
  });
  return runs;
}

/** Runs of consecutive days with no data. */
export function gapsOf(series: readonly Point[]): { from: number; to: number }[] {
  const gaps: { from: number; to: number }[] = [];
  series.forEach((p, i) => {
    if (p.y !== null) return;
    const last = gaps[gaps.length - 1];
    if (last && last.to === i - 1) last.to = i;
    else gaps.push({ from: i, to: i });
  });
  return gaps;
}

/**
 * A line chart drawn as plain SVG, so it renders on the server and needs no script. Each point carries its own
 * <title>, which gives a tooltip on hover and is read out by screen readers, and the figures are repeated in the
 * tables on the pages that use it. A day with no data (a day no imported file covers) breaks the line and is shaded:
 * it is not drawn as zero, because a zero would say "nothing happened" when the truth is "nothing is known".
 */
export function LineChart({ label, points, compare, format, height = 220 }: Props) {
  if (points.length === 0) return null;
  const innerW = WIDTH - PAD.left - PAD.right;
  const innerH = height - PAD.top - PAD.bottom;
  const values = known(points);
  if (values.length === 0) return <p className="text-sm text-muted">No data for these days: no imported file covers them.</p>;
  const max = niceMax(maxOf([...values, ...known(compare ?? [])], 0));
  const count = points.length;
  const x = (index: number) => PAD.left + (count <= 1 ? innerW / 2 : (index / (count - 1)) * innerW);
  const y = (value: number) => PAD.top + innerH - (Math.max(0, value) / max) * innerH;
  const base = PAD.top + innerH;
  const step = count <= 1 ? innerW : innerW / (count - 1);

  const pathOf = (series: readonly Point[]) =>
    runsOf(series)
      .map(({ from, to }) =>
        series
          .slice(from, to + 1)
          .map((p, i) => `${i === 0 ? "M" : "L"}${x(from + i).toFixed(1)} ${y(p.y as number).toFixed(1)}`)
          .join(" "),
      )
      .join(" ");
  const areas = runsOf(points)
    .filter(({ from, to }) => to > from)
    .map(({ from, to }) => {
      const line = points
        .slice(from, to + 1)
        .map((p, i) => `${i === 0 ? "M" : "L"}${x(from + i).toFixed(1)} ${y(p.y as number).toFixed(1)}`)
        .join(" ");
      return `${line} L${x(to).toFixed(1)} ${base} L${x(from).toFixed(1)} ${base} Z`;
    });
  const isolated = new Set(runsOf(points).filter(({ from, to }) => from === to).map(({ from }) => from));
  const gaps = gapsOf(points);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((share) => share * max);
  const labelAt = [0, Math.floor((count - 1) / 2), count - 1].filter((v, i, all) => all.indexOf(v) === i);
  const total = values.reduce((sum, v) => sum + v, 0);
  const withData = values.length;

  return (
    <figure className="w-full">
      <svg
        viewBox={`0 0 ${WIDTH} ${height}`}
        role="img"
        aria-label={`${label}: ${count} days${withData < count ? `, ${withData} with data` : ""}, from ${format(minOf(values, 0))} to ${format(maxOf(values, 0))}, ${format(total)} in all`}
        className="h-auto w-full"
      >
        {gaps.map(({ from, to }) => (
          <rect key={`gap-${from}`} x={x(from) - step / 2} y={PAD.top} width={(to - from + 1) * step} height={innerH} fill="var(--line)" opacity={0.45}>
            <title>{from === to ? `${formatDay(points[from].x)}: no data (no imported file covers this day)` : `${formatDay(points[from].x)} to ${formatDay(points[to].x)}: no data (no imported file covers these days)`}</title>
          </rect>
        ))}
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(tick)} y2={y(tick)} stroke="var(--line)" strokeWidth={1} />
            <text x={PAD.left - 8} y={y(tick) + 4} textAnchor="end" fontSize={11} fill="var(--muted)">
              {format(tick)}
            </text>
          </g>
        ))}
        {labelAt.map((index) => (
          <text key={index} x={x(index)} y={height - 6} textAnchor={index === 0 ? "start" : index === count - 1 ? "end" : "middle"} fontSize={11} fill="var(--muted)">
            {formatDay(points[index].x).replace(/ \d{4}$/, "")}
          </text>
        ))}

        {compare && known(compare).length > 0 && <path d={pathOf(compare)} fill="none" stroke="var(--muted)" strokeWidth={1.5} strokeDasharray="4 4" />}
        {areas.map((d, i) => (
          <path key={i} d={d} fill="var(--accent)" opacity={0.1} />
        ))}
        <path d={pathOf(points)} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) =>
          p.y !== null && (count <= 62 || isolated.has(i)) ? (
            <circle key={p.x} cx={x(i)} cy={y(p.y)} r={count <= 31 || isolated.has(i) ? 3 : 2} fill="var(--accent)" stroke="var(--surface)" strokeWidth={1}>
              <title>{`${formatDay(p.x)}: ${format(p.y)}`}</title>
            </circle>
          ) : null,
        )}
      </svg>
      {((compare && known(compare).length > 0) || gaps.length > 0) && (
        <figcaption className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
          {compare && known(compare).length > 0 && (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden className="h-0.5 w-4 rounded bg-accent" />
                This period
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden className="w-4 border-t-2 border-dashed border-muted" />
                Previous period
              </span>
            </>
          )}
          {gaps.length > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-2.5 rounded-sm bg-line" />
              No data on these days: nothing imported covers them, or there was nothing to measure (not zero)
            </span>
          )}
        </figcaption>
      )}
    </figure>
  );
}
