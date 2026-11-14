import { formatDay } from "@/features/imports/format";
import { maxOf, minOf } from "./extent";

/** `y` is null for a day no imported file covers: no data, which is not the same as a zero day, and has no bar. */
export type SignedPoint = { x: string; y: number | null };

type Props = {
  /** What the chart shows, for screen readers and as the chart's title. */
  label: string;
  points: SignedPoint[];
  format: (value: number) => string;
  height?: number;
};

const WIDTH = 720;
const PAD = { top: 12, right: 12, bottom: 24, left: 56 };

/** A round bound for an axis, so ticks land on tidy numbers. */
function niceBound(max: number): number {
  if (max <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(max));
  const scaled = max / magnitude;
  const step = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((candidate) => scaled <= candidate) ?? 10;
  return step * magnitude;
}

/**
 * One bar per day, rising above the zero line for a gain and hanging below it for a loss, drawn as plain SVG so it renders on the
 * server. Unlike a line chart it keeps a negative day below zero rather than flattening it. Each bar carries its own <title>
 * (a tooltip on hover, read out by screen readers); every day's figures are in the screen's export. A day with no data has no bar and
 * is shaded, so it can't be read as a day that broke even.
 */
export function SignedBars({ label, points, format, height = 220 }: Props) {
  if (points.length === 0) return null;
  const values = points.flatMap((p) => (p.y === null ? [] : [p.y]));
  if (values.length === 0) return <p className="text-sm text-muted">No data for these days: no imported file covers them.</p>;
  const innerW = WIDTH - PAD.left - PAD.right;
  const innerH = height - PAD.top - PAD.bottom;
  const top = niceBound(maxOf(values, 0));
  const lowest = minOf(values, 0);
  const bottom = lowest < 0 ? niceBound(-lowest) : 0;
  const span = top + bottom;
  const y = (value: number) => PAD.top + ((top - value) / span) * innerH;
  const slot = innerW / points.length;
  const barWidth = Math.max(Math.min(slot * 0.72, 18), 1);
  const ticks = [...new Set([-bottom, bottom > 0 ? -bottom / 2 : null, 0, top / 2, top].filter((tick): tick is number => tick !== null))];
  const labelAt = [0, Math.floor((points.length - 1) / 2), points.length - 1].filter((v, i, all) => all.indexOf(v) === i);
  const total = values.reduce((sum, v) => sum + v, 0);
  const missing = points.length - values.length;

  return (
    <figure className="w-full">
      <svg
        viewBox={`0 0 ${WIDTH} ${height}`}
        role="img"
        aria-label={`${label}: ${points.length} days${missing > 0 ? `, ${values.length} with data` : ""}, ${format(total)} in all, from ${format(lowest)} to ${format(maxOf(values, 0))} a day`}
        className="h-auto w-full"
      >
        {points.map((point, index) =>
          point.y === null ? (
            <rect key={`gap-${point.x}`} x={PAD.left + slot * index} y={PAD.top} width={slot} height={innerH} fill="var(--line)" opacity={0.45}>
              <title>{`${formatDay(point.x)}: no data (no imported file covers this day)`}</title>
            </rect>
          ) : null,
        )}
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(tick)} y2={y(tick)} stroke={tick === 0 ? "var(--line-strong)" : "var(--line)"} strokeWidth={1} />
            <text x={PAD.left - 8} y={y(tick) + 4} textAnchor="end" fontSize={11} fill="var(--muted)">
              {format(tick)}
            </text>
          </g>
        ))}
        {labelAt.map((index) => (
          <text key={index} x={PAD.left + slot * index + slot / 2} y={height - 6} textAnchor={index === 0 ? "start" : index === points.length - 1 ? "end" : "middle"} fontSize={11} fill="var(--muted)">
            {formatDay(points[index].x).replace(/ \d{4}$/, "")}
          </text>
        ))}
        {points.map((point, index) => {
          if (point.y === null) return null;
          const x = PAD.left + slot * index + (slot - barWidth) / 2;
          const upper = Math.min(y(point.y), y(0));
          const height2 = Math.max(Math.abs(y(point.y) - y(0)), point.y === 0 ? 0 : 1);
          return (
            <rect key={point.x} x={x} y={upper} width={barWidth} height={height2} rx={1} fill={point.y < 0 ? "var(--critical)" : "var(--accent)"} opacity={point.y < 0 ? 0.9 : 0.85}>
              <title>{`${formatDay(point.x)}: ${format(point.y)}`}</title>
            </rect>
          );
        })}
      </svg>
      <figcaption className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-sm bg-accent" />
          Gain
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-sm bg-critical" />
          Loss
        </span>
        {missing > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-sm bg-line" />
            No data on these days: nothing imported covers them, or there was nothing to measure (not zero)
          </span>
        )}
      </figcaption>
    </figure>
  );
}
