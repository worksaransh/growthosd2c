import { formatDay } from "@/features/imports/format";
import { maxOf, minOf } from "./extent";

export type Point = { x: string; y: number };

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

/**
 * A line chart drawn as plain SVG, so it renders on the server and needs no script. Each point carries its own
 * <title>, which gives a tooltip on hover and is read out by screen readers, and the figures are repeated in the
 * tables on the pages that use it.
 */
export function LineChart({ label, points, compare, format, height = 220 }: Props) {
  if (points.length === 0) return null;
  const innerW = WIDTH - PAD.left - PAD.right;
  const innerH = height - PAD.top - PAD.bottom;
  const max = niceMax(maxOf([...points.map((p) => p.y), ...(compare ?? []).map((p) => p.y)], 0));
  const x = (index: number, count: number) => PAD.left + (count <= 1 ? innerW / 2 : (index / (count - 1)) * innerW);
  const y = (value: number) => PAD.top + innerH - (Math.max(0, value) / max) * innerH;

  const path = (series: Point[]) => series.map((p, i) => `${i === 0 ? "M" : "L"}${x(i, series.length).toFixed(1)} ${y(p.y).toFixed(1)}`).join(" ");
  const area = `${path(points)} L${x(points.length - 1, points.length).toFixed(1)} ${PAD.top + innerH} L${x(0, points.length).toFixed(1)} ${PAD.top + innerH} Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((share) => share * max);
  const labelAt = [0, Math.floor((points.length - 1) / 2), points.length - 1].filter((v, i, all) => all.indexOf(v) === i);
  const total = points.reduce((sum, p) => sum + p.y, 0);

  return (
    <figure className="w-full">
      <svg
        viewBox={`0 0 ${WIDTH} ${height}`}
        role="img"
        aria-label={`${label}: ${points.length} days, from ${format(minOf(points.map((p) => p.y), 0))} to ${format(maxOf(points.map((p) => p.y), 0))}, ${format(total)} in all`}
        className="h-auto w-full"
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(tick)} y2={y(tick)} stroke="var(--line)" strokeWidth={1} />
            <text x={PAD.left - 8} y={y(tick) + 4} textAnchor="end" fontSize={11} fill="var(--muted)">
              {format(tick)}
            </text>
          </g>
        ))}
        {labelAt.map((index) => (
          <text key={index} x={x(index, points.length)} y={height - 6} textAnchor={index === 0 ? "start" : index === points.length - 1 ? "end" : "middle"} fontSize={11} fill="var(--muted)">
            {formatDay(points[index].x).replace(/ \d{4}$/, "")}
          </text>
        ))}

        {compare && compare.length > 0 && <path d={path(compare)} fill="none" stroke="var(--muted)" strokeWidth={1.5} strokeDasharray="4 4" />}
        <path d={area} fill="var(--accent)" opacity={0.1} />
        <path d={path(points)} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {points.length <= 62 &&
          points.map((p, i) => (
            <circle key={p.x} cx={x(i, points.length)} cy={y(p.y)} r={points.length <= 31 ? 3 : 2} fill="var(--accent)" stroke="var(--surface)" strokeWidth={1}>
              <title>{`${formatDay(p.x)}: ${format(p.y)}`}</title>
            </circle>
          ))}
      </svg>
      {compare && compare.length > 0 && (
        <figcaption className="mt-1 flex items-center gap-4 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="h-0.5 w-4 rounded bg-accent" />
            This period
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="w-4 border-t-2 border-dashed border-muted" />
            Previous period
          </span>
        </figcaption>
      )}
    </figure>
  );
}
