import { Notice } from "@/components/ui/Notice";
import { formatDay } from "@/features/imports/format";
import type { DateRange } from "@/lib/date-range";
import { periodCoverage } from "@/lib/metrics/kpis";
import type { OrderCoverage } from "@/lib/metrics/sales";

/** Says so when the chosen dates go beyond the orders that were imported, instead of letting a short total pass for a real one. */
export function PeriodNotice({ range, coverage }: { range: DateRange; coverage: OrderCoverage }) {
  const state = periodCoverage(range, coverage);
  if (state === "complete" || !coverage) return null;
  return state === "none" ? (
    <Notice tone="info" title="No orders in this period">
      Orders are imported for {formatDay(coverage.from)} to {formatDay(coverage.to)}. Choose dates in that range, or import more orders.
    </Notice>
  ) : (
    <Notice tone="warning" title="Partial period">
      Orders are imported for {formatDay(coverage.from)} to {formatDay(coverage.to)}, and this period goes beyond them, so the figures cover only part of it.
    </Notice>
  );
}
