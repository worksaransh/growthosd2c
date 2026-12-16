import { Notice } from "@/components/ui/Notice";
import { formatDay } from "@/features/imports/format";
import type { DateRange } from "@/lib/date-range";
import { missingSpans, rangeCoverage, type ImportCoverage } from "@/lib/metrics/coverage";

type Props = {
  range: DateRange;
  /** The first and last day that was imported and the days between with nothing imported, or null when nothing has been. */
  coverage: ImportCoverage;
  /** What was imported, as the notice names it. */
  what?: "orders" | "ad figures" | "shipments" | "transactions";
};

const days = (span: DateRange) => (span.from === span.to ? formatDay(span.from) : `${formatDay(span.from)} to ${formatDay(span.to)}`);

/** Says so when the chosen dates go beyond, or across a gap in, what was imported, instead of letting a short total pass for a real one. */
export function PeriodNotice({ range, coverage, what = "orders" }: Props) {
  const state = rangeCoverage(range, coverage);
  if (state === "complete" || !coverage) return null;
  const Subject = what.charAt(0).toUpperCase() + what.slice(1);
  if (state === "none") {
    return (
      <Notice tone="info" title={`No ${what} in this period`}>
        {Subject} are imported for {formatDay(coverage.from)} to {formatDay(coverage.to)}
        {coverage.gaps.length > 0 ? `, except ${coverage.gaps.map(days).join(", ")}` : ""}. Choose dates in that range, or import more.
      </Notice>
    );
  }
  const missing = missingSpans(range, coverage);
  return (
    <Notice tone="warning" title="Partial period">
      {Subject} are imported for {formatDay(coverage.from)} to {formatDay(coverage.to)}
      {coverage.gaps.length > 0 ? `, except ${coverage.gaps.map(days).join(", ")}` : ""}. Nothing is imported for {missing.map(days).join(", ")}, so the
      figures cover only part of this period.
    </Notice>
  );
}
