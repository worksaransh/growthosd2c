import { formatInr } from "@/lib/format";
import type { Basis, Cell, PnlRow } from "@/lib/metrics/monthly-pnl";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const monthTitle = (month: string): string => `${MONTHS[Number(month.slice(5, 7)) - 1]}-${month.slice(2, 4)}`;

const BASIS_NOTE: Record<Basis, string> = {
  shopify: "Counted from the Shopify orders",
  calculated: "Calculated (GST taken out at 18%, or added up from other lines)",
  bill: "Actual: typed in from the bill",
  platform: "Actual: the ad platform's own spend, because no bill is entered for the month",
  partial: "Partial: a whole section of costs has no bills yet, so this is not the final result",
  missing: "No figure yet",
};
// Beside a figure: † from the ad platform, * partial. Everything else is plain.
const MARK: Partial<Record<Basis, string>> = { platform: "†", partial: "*" };

function Figure({ entry, count }: { entry: Cell; count?: boolean }) {
  if (entry.value === null) {
    return (
      <span className="text-muted" title={BASIS_NOTE.missing}>
        <span aria-hidden>—</span>
        <span className="sr-only">No figure yet</span>
      </span>
    );
  }
  const text = count ? entry.value.toLocaleString("en-IN") : formatInr(entry.value);
  return (
    <span title={BASIS_NOTE[entry.basis]} className={entry.value < 0 ? "text-critical" : undefined}>
      {text}
      {MARK[entry.basis] && <sup aria-label={entry.basis === "platform" ? " from the ad platform" : " partial"}>{MARK[entry.basis]}</sup>}
    </span>
  );
}

export function MonthlyPnlTable({ months, rows }: { months: string[]; rows: PnlRow[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface">
      <table className="w-full min-w-[720px] border-collapse text-sm tabular-nums">
        <caption className="sr-only">Monthly profit and loss, one column per month, in rupees</caption>
        <thead>
          <tr className="border-b border-line text-left text-xs text-muted">
            <th scope="col" className="sticky left-0 bg-surface px-3 py-2 font-medium">
              Line item (₹)
            </th>
            {months.map((month) => (
              <th key={month} scope="col" className="px-3 py-2 text-right font-medium">
                {monthTitle(month)}
              </th>
            ))}
            <th scope="col" className="px-3 py-2 text-right font-medium">
              Total
            </th>
            <th scope="col" className="px-3 py-2 text-right font-medium">
              % of revenue
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) =>
            row.kind === "section" ? (
              <tr key={row.key} className="bg-wash">
                <th scope="rowgroup" colSpan={months.length + 3} className="px-3 py-1.5 text-left text-xs font-semibold uppercase tracking-wide text-ink-2">
                  {row.label}
                </th>
              </tr>
            ) : (
              <tr key={row.key} className={`border-b border-line last:border-0 ${row.kind === "total" ? "font-semibold" : ""} ${row.kind === "memo" ? "text-muted" : ""}`}>
                <th scope="row" className={`sticky left-0 bg-surface px-3 py-2 text-left ${row.kind === "line" || row.kind === "memo" ? "pl-6 font-normal" : ""}`}>
                  {row.label}
                  {row.covers && (
                    <span className="ml-2 text-xs font-normal text-muted">
                      {row.covers.have} of {row.covers.of} lines
                    </span>
                  )}
                </th>
                {row.months.map((entry, index) => (
                  <td key={months[index]} className="px-3 py-2 text-right">
                    <Figure entry={entry} count={row.key === "orders"} />
                  </td>
                ))}
                <td className="px-3 py-2 text-right">
                  <Figure entry={row.total} count={row.key === "orders"} />
                </td>
                <td className="px-3 py-2 text-right text-ink-2">{row.share === null ? "" : `${row.share.toFixed(1)}%`}</td>
              </tr>
            ),
          )}
        </tbody>
      </table>
    </div>
  );
}
