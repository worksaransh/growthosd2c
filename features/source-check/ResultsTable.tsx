import { DataStatusBadge } from "@/components/ui/DataStatusBadge";
import { formatInr, formatInteger } from "@/lib/format";
import type { CheckResult } from "@/lib/reconciliation/source-check";

const value = (result: CheckResult, amount: number) => (result.metric === "orders" ? formatInteger(amount) : formatInr(amount));
const signed = (result: CheckResult) => {
  if (result.difference === 0) return result.metric === "orders" ? "0" : formatInr(0);
  const text = value(result, Math.abs(result.difference));
  return `${result.difference > 0 ? "+" : "−"}${text}`;
};

/** The four figures side by side: the dashboard's, Shopify's, the gap, and Verified or Mismatch (a word and an icon, never colour alone). */
export function ResultsTable({ results }: { results: readonly CheckResult[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
            <th className="py-2 pr-3 font-medium">Figure</th>
            <th className="px-3 py-2 text-right font-medium">Dashboard</th>
            <th className="px-3 py-2 text-right font-medium">Shopify</th>
            <th className="px-3 py-2 text-right font-medium">Difference</th>
            <th className="py-2 pl-3 font-medium">Status</th>
          </tr>
        </thead>
        <tbody>
          {results.map((result) => (
            <tr key={result.metric} className="border-b border-line align-top last:border-0">
              <td className="py-2 pr-3">
                {result.label}
                {result.note && <p className="mt-0.5 max-w-prose text-xs text-ink-2">{result.note}</p>}
              </td>
              <td className="px-3 py-2 text-right tabular-nums">{value(result, result.dashboard)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{value(result, result.source)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{signed(result)}</td>
              <td className="py-2 pl-3">
                <DataStatusBadge status={result.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
