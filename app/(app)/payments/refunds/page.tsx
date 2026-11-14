import { LineChart } from "@/components/charts/LineChart";
import { coveredCompare, coveredPoints } from "@/components/charts/points";
import { DataTable } from "@/components/ui/DataTable";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { KpiGrid } from "@/features/dashboard/KpiGrid";
import { formatWhen } from "@/features/imports/format";
import { PaymentsPage } from "@/features/payments/PaymentsPage";
import { dashboardContext } from "@/lib/dashboard/context";
import { comparedWith } from "@/lib/date-range";
import { formatInr, formatInteger } from "@/lib/format";
import { PAYMENTS_DEFINITIONS } from "@/lib/metrics/definitions";
import { refundList, refundsByDay } from "@/lib/metrics/payments";

const dash = "—";
const RECENT = 25;

export default async function PaymentRefundsPage(props: PageProps<"/payments/refunds">) {
  const ctx = await dashboardContext("/payments/refunds", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, scope, filters, timeZone, current, previous } = ctx;

  return (
    <PaymentsPage
      ctx={ctx}
      path="/payments/refunds"
      exportIds={["payment-refunds", "payment-transactions"]}
      render={async (data) => {
        const refunds = data.refunds;
        const has = refunds !== null && refunds.current.count > 0;
        const [daily, previousDaily, recent] = has
          ? await Promise.all([refundsByDay(user.businessId, current, scope.range, timeZone), refundsByDay(user.businessId, previous, scope.compare, timeZone), refundList(user.businessId, current, { limit: RECENT })])
          : [[], [], []];
        const points = coveredPoints(daily, data.coverage, (day) => day.amount);
        const compare = coveredCompare(previousDaily, points, data.coverage, (day) => day.amount);

        return (
          <>
            <KpiGrid compareLabel={comparedWith(filters.compare.preset, scope.compare)} items={[data.tiles.refund_amount, data.tiles.refund_count, data.tiles.refund_rate, data.tiles.chargebacks]} />

            {!refunds && (
              <Notice tone="info" title="No refund report imported">
                Import PayU&apos;s refund report to see what was refunded, when and why. Chargebacks come from the transaction report, so they show above either way.
              </Notice>
            )}

            {has && (
              <>
                <section aria-labelledby="trend-title">
                  <h2 id="trend-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
                    Refunded by day
                  </h2>
                  <div className="rounded-lg border border-line bg-surface p-4">
                    <LineChart label="Refunded by day" points={points} compare={compare} format={(value) => formatInr(value)} />
                  </div>
                </section>

                <section aria-labelledby="recent-title">
                  <h2 id="recent-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
                    Latest {Math.min(RECENT, refunds.current.count)} of {formatInteger(refunds.current.count)} refunds
                  </h2>
                  <DataTable
                    caption="Latest refunds"
                    rows={recent}
                    rowKey={(row) => row.refundKey}
                    columns={[
                      { key: "at", header: "Refunded", render: (row) => <span className="whitespace-nowrap">{formatWhen(row.at.toISOString(), timeZone)}</span> },
                      { key: "order", header: "Order", render: (row) => row.orderRef ?? dash },
                      { key: "amount", header: "Amount", align: "right", render: (row) => formatInr(row.amount) },
                      { key: "reason", header: "Reason", hideOnNarrow: true, render: (row) => <span className="text-ink-2">{row.reason ?? dash}</span> },
                      { key: "status", header: "Status", hideOnNarrow: true, render: (row) => row.status ?? dash },
                    ]}
                  />
                </section>
              </>
            )}

            {refunds && refunds.current.count === 0 && data.covered !== "none" && (
              <Notice tone="info" title="No refunds in this period">
                The refund report has no refund made between these dates.
              </Notice>
            )}

            <details className="rounded-lg border border-line bg-surface px-4 py-3 text-sm">
              <summary className="cursor-pointer font-medium">How this is calculated</summary>
              <dl className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-[14rem_1fr]">
                {[PAYMENTS_DEFINITIONS[6], PAYMENTS_DEFINITIONS[9]].map(([term, definition]) => (
                  <div key={term} className="contents">
                    <dt className="font-medium">{term}</dt>
                    <dd className="text-ink-2">{definition}</dd>
                  </div>
                ))}
              </dl>
            </details>
          </>
        );
      }}
    />
  );
}
