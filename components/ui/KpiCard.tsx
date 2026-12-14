import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import type { DataStatus } from "@/lib/data-status";
import { computeDelta, formatKpiValue, type DeltaTone, type KpiUnit, type Polarity } from "@/lib/format";
import { DataStatusBadge } from "./DataStatusBadge";

type KpiCardProps = {
  label: string;
  /** Where clicking the tile drills down to. Without one the tile is just a display. */
  href?: string;
  unit: KpiUnit;
  polarity: Polarity;
  status: DataStatus;
  /** null means there is no data: the tile says so instead of showing a number. */
  value: number | null;
  previous?: number | null;
  compareLabel?: string;
  /** Why there is no value, shown when value is null. */
  reason?: string;
  /** The figure is a count as of a day (stock), not something to set against another period: no "No comparison available" line. */
  noComparison?: boolean;
};

const DIRECTION_ICON = { up: ArrowUpRight, down: ArrowDownRight, flat: Minus };
// The arrow's color carries good/bad, and the word repeats it for anyone who can't see the color.
const TONE_ICON_CLASS: Record<DeltaTone, string> = { good: "text-good", bad: "text-critical", neutral: "text-muted" };
const TONE_WORD: Record<DeltaTone, string> = { good: "better", bad: "worse", neutral: "" };

export function KpiCard({ label, href, unit, polarity, status, value, previous, compareLabel, reason, noComparison }: KpiCardProps) {
  const delta = value !== null && previous != null ? computeDelta(unit, value, previous, polarity) : null;
  const DeltaIcon = delta ? DIRECTION_ICON[delta.direction] : null;

  const className = `flex min-h-28 flex-col gap-0.5 rounded-lg border border-line bg-surface p-4 ${href ? "transition-colors hover:border-line-strong hover:shadow-md" : ""}`;

  const content = (
    <>
      <h3 className="text-sm text-ink-2">{label}</h3>

      {value === null ? (
        <p className="text-[1.75rem] font-semibold leading-9 text-muted">
          <span aria-hidden>—</span>
          <span className="sr-only">No data available</span>
        </p>
      ) : (
        <p className="text-[1.75rem] font-semibold leading-9 tracking-tight tabular-nums">{formatKpiValue(unit, value)}</p>
      )}

      <div className="mt-auto flex flex-col items-start gap-1 pt-1.5">
        {value === null ? (
          <p className="text-xs text-muted">{reason ?? "No data available"}</p>
        ) : delta && DeltaIcon ? (
          <p className="flex flex-wrap items-center gap-x-1.5 text-xs">
            <span className="inline-flex items-center gap-0.5 font-medium">
              <DeltaIcon size={14} aria-hidden className={TONE_ICON_CLASS[delta.tone]} />
              <span className="sr-only">
                {delta.direction === "up" ? "Up " : delta.direction === "down" ? "Down " : "Unchanged "}
              </span>
              {delta.label}
            </span>
            <span className="text-muted">
              {TONE_WORD[delta.tone] && `${TONE_WORD[delta.tone]}, `}vs {compareLabel ?? "previous period"}
            </span>
          </p>
        ) : noComparison ? null : (
          <p className="text-xs text-muted">No comparison available</p>
        )}
        <DataStatusBadge status={status} quiet />
      </div>
    </>
  );

  return href ? (
    <Link href={href} className={className}>
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  );
}
