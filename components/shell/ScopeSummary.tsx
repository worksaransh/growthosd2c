import { formatRange, type DateRange } from "@/lib/date-range";

/** States the exact dates behind the current filters, so "Last 30 days" is never ambiguous. */
export function ScopeSummary({
  range,
  compare,
  compareLabel,
}: {
  range: DateRange;
  compare: DateRange;
  compareLabel: string;
}) {
  return (
    <p className="mb-6 text-sm text-ink-2">
      <span className="font-medium text-ink">{formatRange(range)}</span>
      <span className="text-muted"> · compared with </span>
      {formatRange(compare)}
      <span className="text-muted"> ({compareLabel.toLowerCase()})</span>
    </p>
  );
}
