import { formatInr, formatInteger } from "@/lib/format";
import type { CohortRow } from "@/lib/metrics/cohorts";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const title = (cohort: string): string => `${MONTHS[Number(cohort.slice(5, 7)) - 1]} ${cohort.slice(0, 4)}`;
const pct = (value: number | null): string => (value === null ? "—" : `${value}%`);

/** How strongly a month's share shades its cell: a darker tint for a higher share, never the only signal (the figure is always written). */
const tint = (value: number | null, max: number): string | undefined =>
  value === null || max === 0 ? undefined : `color-mix(in srgb, var(--accent) ${Math.round(Math.min(value / max, 1) * 45)}%, transparent)`;

export function CohortTable({ rows, anonymousOrders, firstCohort }: { rows: CohortRow[]; anonymousOrders: number; firstCohort: string | null }) {
  const width = Math.max(0, ...rows.map((row) => row.retention.length));
  // Month 0 is always 100%, so the shading is scaled to the later months to make them readable.
  const later = rows.flatMap((row) => row.retention.slice(1)).filter((value): value is number => value !== null);
  const max = Math.max(0, ...later);
  return (
    <div className="flex flex-col gap-6">
      <div className="overflow-x-auto rounded-lg border border-line bg-surface">
        <table className="w-full min-w-[640px] border-collapse text-sm tabular-nums">
          <caption className="sr-only">Customers by month of first order: the share who ordered again in each month since</caption>
          <thead>
            <tr className="border-b border-line text-xs text-muted">
              <th scope="col" className="px-3 py-2 text-left font-medium">
                First order in
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                Customers
              </th>
              {Array.from({ length: width }, (_, k) => (
                <th key={k} scope="col" className="px-2 py-2 text-right font-medium">
                  {k === 0 ? "Month 0" : `+${k}`}
                </th>
              ))}
              <th scope="col" className="px-3 py-2 text-right font-medium">
                2nd order in 60 days
              </th>
              <th scope="col" className="px-3 py-2 text-right font-medium">
                in 90 days
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.cohort} className="border-b border-line last:border-0">
                <th scope="row" className="px-3 py-2 text-left font-medium">
                  {title(row.cohort)}
                  {row.cohort === firstCohort && <span className="ml-1 text-muted" title="The first month of the imported history: it includes people who were customers before then.">*</span>}
                </th>
                <td className="px-3 py-2 text-right">{formatInteger(row.size)}</td>
                {Array.from({ length: width }, (_, k) => {
                  const value = row.retention[k] ?? null;
                  return (
                    <td key={k} className="px-2 py-2 text-right" style={{ background: k === 0 ? undefined : tint(value, max) }}>
                      {k >= row.retention.length ? "" : pct(value)}
                    </td>
                  );
                })}
                <td className="px-3 py-2 text-right">{pct(row.repeat60)}</td>
                <td className="px-3 py-2 text-right">{pct(row.repeat90)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="overflow-x-auto rounded-lg border border-line bg-surface">
        <table className="w-full min-w-[640px] border-collapse text-sm tabular-nums">
          <caption className="sr-only">What each customer has paid in all, by month of first order, cumulative</caption>
          <thead>
            <tr className="border-b border-line text-xs text-muted">
              <th scope="col" className="px-3 py-2 text-left font-medium">
                Paid per customer, so far
              </th>
              {Array.from({ length: width }, (_, k) => (
                <th key={k} scope="col" className="px-2 py-2 text-right font-medium">
                  {k === 0 ? "Month 0" : `+${k}`}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.cohort} className="border-b border-line last:border-0">
                <th scope="row" className="px-3 py-2 text-left font-medium">
                  {title(row.cohort)}
                </th>
                {Array.from({ length: width }, (_, k) => {
                  const value = row.paidPerCustomer[k] ?? null;
                  return (
                    <td key={k} className="px-2 py-2 text-right">
                      {k >= row.paidPerCustomer.length ? "" : value === null ? "—" : formatInr(value)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-ink-2">
        A cohort is the customers whose first order (one that was not cancelled) was in that month, in your business&apos;s time zone. Each cell is the share of them who ordered again in that month;
        the second table adds up what each customer has paid so far (after refunds, GST and shipping included), which is sales, not profit. A dash is a month that is not over yet, or a 60 or 90 day
        window that some of the customers have not had the full length of. This looks at all imported orders, whatever dates are chosen above.
        {firstCohort && " * The first month of the imported history includes people who had already bought before it."}
        {anonymousOrders > 0 && ` ${formatInteger(anonymousOrders)} orders have no email or phone, so their buyers are not in any cohort.`}
      </p>
    </div>
  );
}
