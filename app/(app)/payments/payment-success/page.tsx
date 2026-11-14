import { BarList } from "@/components/charts/BarList";
import { LineChart } from "@/components/charts/LineChart";
import { isCoveredDay } from "@/components/charts/points";
import { DataTable } from "@/components/ui/DataTable";
import { AccessDenied } from "@/features/access/AccessDenied";
import { KpiGrid } from "@/features/dashboard/KpiGrid";
import { PaymentsPage } from "@/features/payments/PaymentsPage";
import { dashboardContext } from "@/lib/dashboard/context";
import { comparedWith } from "@/lib/date-range";
import { formatInteger, formatPercent } from "@/lib/format";
import { PAYMENTS_DEFINITIONS } from "@/lib/metrics/definitions";
import { paymentSuccessRate } from "@/lib/metrics/formulas";
import { failureReasons, paymentsBy, paymentsByDay } from "@/lib/metrics/payments";

const dash = "—";
const show = (value: number | null) => (value === null ? dash : formatPercent(value));

export default async function PaymentSuccessPage(props: PageProps<"/payments/payment-success">) {
  const ctx = await dashboardContext("/payments/payment-success", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, scope, filters, timeZone, current, previous } = ctx;

  return (
    <PaymentsPage
      ctx={ctx}
      path="/payments/payment-success"
      exportIds={["payment-modes", "payment-transactions"]}
      render={async (data) => {
        const c = data.current;
        const hasPayments = data.covered !== "none" && c.attempts > 0;
        const [daily, previousDaily, modes, banks, reasons] = hasPayments
          ? await Promise.all([
              paymentsByDay(user.businessId, current, scope.range, timeZone),
              paymentsByDay(user.businessId, previous, scope.compare, timeZone),
              paymentsBy(user.businessId, current, "mode"),
              paymentsBy(user.businessId, current, "bank", 10),
              failureReasons(user.businessId, current),
            ])
          : [[], [], [], [], []];
        // A day on which no attempt was settled one way or the other has no rate, and so has no data: a gap in the line, never a zero. The same goes for
        // a day no imported file covers.
        const rate = (day: (typeof daily)[number]) => (isCoveredDay(day.day, data.coverage) ? paymentSuccessRate(day.success, day.failed, day.cancelled) : null);
        const points = daily.map((day) => ({ x: day.day, y: rate(day) }));
        const compare = previousDaily.slice(0, points.length).map((day, index) => ({ x: points[index].x, y: rate(day) }));

        return (
          <>
            <KpiGrid
              compareLabel={comparedWith(filters.compare.preset, scope.compare)}
              items={[data.tiles.success_rate, data.tiles.success, data.tiles.failed, data.tiles.abandoned, data.tiles.lost_value, data.tiles.pending]}
            />

            {hasPayments && (
              <>
                {points.length > 1 && (
                  <section aria-labelledby="trend-title">
                    <h2 id="trend-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
                      Payment success rate by day
                    </h2>
                    <div className="rounded-lg border border-line bg-surface p-4">
                      <LineChart label="Payment success rate by day" points={points} compare={compare} format={(value) => formatPercent(value)} />
                    </div>
                  </section>
                )}

                <section aria-labelledby="mode-title">
                  <h2 id="mode-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
                    By payment mode
                  </h2>
                  <DataTable
                    caption="Payment success by mode"
                    rows={modes}
                    rowKey={(row) => row.key}
                    columns={[
                      { key: "mode", header: "Mode", render: (row) => <span className="font-medium">{row.key}</span> },
                      { key: "attempts", header: "Attempts", align: "right", render: (row) => formatInteger(row.attempts) },
                      { key: "rate", header: "Success rate", align: "right", render: (row) => show(paymentSuccessRate(row.success, row.failed, row.cancelled)) },
                      { key: "failed", header: "Failed", align: "right", hideOnNarrow: true, render: (row) => formatInteger(row.failed) },
                      { key: "backed", header: "Backed out", align: "right", hideOnNarrow: true, render: (row) => formatInteger(row.cancelled) },
                    ]}
                  />
                </section>

                <div className="grid gap-6 md:grid-cols-2">
                  <section aria-labelledby="bank-title">
                    <h2 id="bank-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
                      By bank (the ten with the most attempts)
                    </h2>
                    <DataTable
                      caption="Payment success by bank"
                      rows={banks}
                      rowKey={(row) => row.key}
                      columns={[
                        { key: "bank", header: "Bank", render: (row) => <span className="font-medium">{row.key}</span> },
                        { key: "attempts", header: "Attempts", align: "right", render: (row) => formatInteger(row.attempts) },
                        { key: "rate", header: "Success rate", align: "right", render: (row) => show(paymentSuccessRate(row.success, row.failed, row.cancelled)) },
                      ]}
                    />
                  </section>
                  {reasons.length > 0 && (
                    <section aria-labelledby="reasons-title" className="rounded-lg border border-line bg-surface p-4">
                      <h2 id="reasons-title" className="mb-3 text-sm font-semibold">
                        Why attempts failed
                      </h2>
                      <BarList label="Failed attempts by reason" bars={reasons.map((row) => ({ label: row.reason, value: row.attempts }))} format={formatInteger} />
                    </section>
                  )}
                </div>
              </>
            )}

            <details className="rounded-lg border border-line bg-surface px-4 py-3 text-sm">
              <summary className="cursor-pointer font-medium">How this is calculated</summary>
              <dl className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-[14rem_1fr]">
                {[PAYMENTS_DEFINITIONS[0], PAYMENTS_DEFINITIONS[1]].map(([term, definition]) => (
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
