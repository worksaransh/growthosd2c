import Link from "next/link";
import { Notice } from "@/components/ui/Notice";
import type { Statement } from "@/lib/metrics/profit-statement";

const list = (names: readonly string[]): string => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

type Props = {
  statement: Statement;
  /** Whether any shipments report is imported: without one, orders that came back can't be taken out of revenue. */
  shipmentsImported: boolean;
  /** What the screen is about: a margin or a profit. */
  of?: "contribution" | "operating profit";
};

/** Says out loud what a margin leaves out, estimates or knows only in part, so nobody reads one without knowing. */
// What sits below contribution only matters to a screen about operating profit.
const BELOW_CONTRIBUTION = new Set(["Fixed expenses", "Other expenses"]);

export function ProfitNotices({ statement, shipmentsImported, of = "contribution" }: Props) {
  const relevant = (names: readonly string[]) => (of === "contribution" ? names.filter((name) => !BELOW_CONTRIBUTION.has(name)) : names);
  const notIncluded = relevant(statement.notIncluded);
  const partial = relevant(statement.partial);
  const estimated = relevant(statement.estimated);
  const gaps = notIncluded.length > 0 || partial.length > 0;
  const notes = [
    notIncluded.length > 0 ? `Not included, for want of any figure: ${list(notIncluded)}.` : null,
    partial.length > 0 ? `Known for only some orders or days: ${list(partial)}.` : null,
    estimated.length > 0 ? `Estimated from rules in Cost Master where no report has the real figure: ${list(estimated)}.` : null,
  ].filter((note): note is string => note !== null);

  return (
    <>
      {(gaps || estimated.length > 0) && (
        <Notice tone={gaps ? "warning" : "info"} title={gaps ? `Some costs are left out or only partly known, so this ${of} looks better than it is` : `This ${of} includes estimates`}>
          <ul className="mt-1 flex flex-col gap-1">
            {notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
          <p className="mt-2">
            Costs are set in <Link href="/profitability/cost-master" className="underline">Cost Master</Link>; imported reports replace estimates. A cost that is left out makes the margin look better than it is.
          </p>
        </Notice>
      )}
      {!shipmentsImported && (
        <Notice tone="info" title="Orders that came back can't be taken out yet">
          No shipments report is imported, so an order Shopify counts as a sale but whose parcel came back (RTO) still counts as revenue here. Import Prozo&apos;s shipments report to take those orders out.
        </Notice>
      )}
    </>
  );
}
