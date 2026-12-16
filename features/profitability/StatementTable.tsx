import Link from "next/link";
import { DataStatusBadge } from "@/components/ui/DataStatusBadge";
import { formatInr, formatPercent } from "@/lib/format";
import type { Statement, StatementLine } from "@/lib/metrics/profit-statement";

const TAKEN_OFF = new Set(["cost", "expense"]);

/** A minus sign and a non-breaking space, so the sign stays with its figure when the column is narrow. */
const MINUS = String.fromCharCode(0x2212, 0x00a0);

/** A cost is written with a minus in front, so the column reads as a walk down from revenue. */
function amountText(line: StatementLine): string {
  if (line.amount === null) return "—";
  if (TAKEN_OFF.has(line.kind) && line.amount !== 0) return `${MINUS}${formatInr(Math.abs(line.amount))}`;
  return formatInr(line.amount);
}

type Props = {
  caption: string;
  statement: Statement;
  /** The statement for the period being compared with, and what to call it. Shown only where both periods are whole. */
  compare?: { statement: Statement; label: string } | null;
  /** The keys of the lines to leave out. */
  hide?: readonly string[];
  /** Under the expense lines: each category in the period, so the P&L says what the fixed costs are. */
  detail?: Record<string, { label: string; amount: number }[]>;
  /** The date filters as a query string, carried onto a line's link so the screen it opens covers the same days. */
  query?: string;
};

const whole = (status: string) => status !== "partial" && status !== "missing";

/** The walk from net revenue to contribution, one line at a time, each with how far to trust it and where it comes from. */
export function StatementTable({ caption, statement, compare, hide = [], detail, query }: Props) {
  const lines = statement.lines.filter((line) => !hide.includes(line.key));
  const comparable = compare && whole(statement.status) && whole(compare.statement.status);
  const before = (key: string) => compare?.statement.lines.find((line) => line.key === key);

  return (
    <div role="region" aria-label={caption} tabIndex={0} className="relative overflow-x-auto rounded-lg border border-line bg-surface">
      <table className="w-full border-collapse text-left text-sm sm:min-w-[40rem]">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line text-xs text-muted">
            <th scope="col" className="px-3 py-2.5 font-medium">
              Line
            </th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">
              This period
            </th>
            <th scope="col" className="hidden px-3 py-2.5 text-right font-medium sm:table-cell">
              % of revenue kept
            </th>
            {compare && (
              <th scope="col" className="hidden px-3 py-2.5 text-right font-medium sm:table-cell">
                {compare.label}
              </th>
            )}
            <th scope="col" className="hidden px-3 py-2.5 font-medium sm:table-cell">
              Trust
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => {
            const share = line.amount !== null && statement.keptRevenue > 0 && line.kind !== "memo" ? line.amount / statement.keptRevenue : null;
            const previous = before(line.key);
            const rowClass =
              line.kind === "subtotal" ? "border-t border-line-strong bg-wash font-semibold" : line.kind === "memo" || line.kind === "part" ? "text-ink-2" : "";
            return (
              <tr key={line.key} className={`border-b border-line align-top last:border-b-0 ${rowClass}`}>
                <th scope="row" className={`px-3 py-2.5 text-left font-[inherit] ${line.kind === "part" ? "pl-8" : ""}`}>
                  <span className={line.kind === "subtotal" || line.kind === "part" ? "" : "font-medium"}>{line.label}</span>
                  <span className="mt-0.5 block max-w-xl text-xs font-normal text-ink-2">{line.basis}</span>
                  {line.link && (
                    <Link href={query ? `${line.link.href}?${query}` : line.link.href} className="mt-0.5 block text-xs font-medium text-accent underline underline-offset-2">
                      {line.link.label}
                    </Link>
                  )}
                  {detail?.[line.key]?.map((entry) => (
                    <span key={entry.label} className="mt-0.5 flex max-w-xl justify-between gap-4 text-xs font-normal text-ink-2">
                      <span>{entry.label}</span>
                      <span className="tabular-nums">{formatInr(entry.amount)}</span>
                    </span>
                  ))}
                  {/* On a phone the trust label sits under the line instead of in a column of its own. */}
                  <span className="mt-1.5 block sm:hidden">
                    <DataStatusBadge status={line.status} />
                  </span>
                </th>
                <td className="px-3 py-2.5 text-right tabular-nums">
                  {amountText(line)}
                  {compare && (
                    <span className="mt-0.5 block text-xs font-normal text-muted sm:hidden">vs {comparable && previous ? amountText(previous) : "—"}</span>
                  )}
                </td>
                <td className="hidden px-3 py-2.5 text-right tabular-nums text-ink-2 sm:table-cell">{share === null ? "—" : formatPercent(share, 1)}</td>
                {compare && <td className="hidden px-3 py-2.5 text-right tabular-nums text-ink-2 sm:table-cell">{comparable && previous ? amountText(previous) : "—"}</td>}
                <td className="hidden px-3 py-2.5 sm:table-cell">
                  <DataStatusBadge status={line.status} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
