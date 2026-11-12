import { BarList } from "@/components/charts/BarList";
import { DataTable } from "@/components/ui/DataTable";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { KpiGrid } from "@/features/dashboard/KpiGrid";
import { PaymentsPage } from "@/features/payments/PaymentsPage";
import { dashboardContext } from "@/lib/dashboard/context";
import { comparedWith } from "@/lib/date-range";
import { formatInr, formatInteger, formatPercent } from "@/lib/format";
import { PAYMENTS_DEFINITIONS } from "@/lib/metrics/definitions";
import { effectiveFeeRate } from "@/lib/metrics/formulas";
import { paymentsBy } from "@/lib/metrics/payments";

const dash = "—";

export default async function GatewayFeesPage(props: PageProps<"/payments/gateway-fees">) {
  const ctx = await dashboardContext("/payments/gateway-fees", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, scope, filters, current } = ctx;

  return (
    <PaymentsPage
      ctx={ctx}
      path="/payments/gateway-fees"
      exportIds={["payment-modes", "payment-settlements", "payment-transactions"]}
      render={async (data) => {
        const c = data.current;
        const hasPayments = data.covered !== "none" && c.success > 0;
        const modes = hasPayments ? await paymentsBy(user.businessId, current, "mode") : [];
        const withFees = modes.filter((mode) => mode.successWithFee > 0);
        const s = data.settlements?.current;

        return (
          <>
            <KpiGrid
              compareLabel={comparedWith(filters.compare.preset, scope.compare)}
              items={[data.tiles.fees, data.tiles.fees_ex_gst, data.tiles.fee_rate, data.tiles.collected, data.tiles.net_received]}
            />

            {hasPayments && c.successWithFee < c.success && (
              <Notice tone="warning" title={`Fees are known for ${formatInteger(c.successWithFee)} of ${formatInteger(c.success)} successful payments`}>
                {c.successWithFee === 0
                  ? "The imported reports carry no gateway fees, so there is no fee figure. If PayU's settlement report is imported, the fees it lists are shown below."
                  : "The fee figures and the rate cover only the payments whose report carried a fee; the rest are not counted as free."}
              </Notice>
            )}

            {withFees.length > 0 && (
              <>
                <section aria-labelledby="rate-title" className="rounded-lg border border-line bg-surface p-4">
                  <h2 id="rate-title" className="mb-3 text-sm font-semibold">
                    What each way of paying costs you
                  </h2>
                  <BarList
                    label="Effective fee rate by payment mode"
                    bars={withFees.map((mode) => ({ label: mode.key, value: effectiveFeeRate(mode.fees, mode.tax, mode.successAmount) ?? 0, detail: `${formatInr(mode.fees + mode.tax)} on ${formatInr(mode.successAmount)}` }))}
                    format={(value) => formatPercent(value, 2)}
                    showShare={false}
                    max={Math.max(...withFees.map((mode) => effectiveFeeRate(mode.fees, mode.tax, mode.successAmount) ?? 0), 0.0001)}
                  />
                </section>

                <section aria-labelledby="mode-title">
                  <h2 id="mode-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
                    By payment mode
                  </h2>
                  <DataTable
                    caption="Gateway fees by payment mode"
                    rows={withFees}
                    rowKey={(row) => row.key}
                    columns={[
                      { key: "mode", header: "Mode", render: (row) => <span className="font-medium">{row.key}</span> },
                      { key: "collected", header: "Collected", align: "right", render: (row) => formatInr(row.successAmount) },
                      { key: "fees", header: "Fees", align: "right", render: (row) => formatInr(row.fees) },
                      { key: "gst", header: "GST", align: "right", hideOnNarrow: true, render: (row) => formatInr(row.tax) },
                      { key: "rate", header: "Effective rate", align: "right", render: (row) => { const rate = effectiveFeeRate(row.fees, row.tax, row.successAmount); return rate === null ? dash : formatPercent(rate, 2); } },
                      { key: "count", header: "Payments with a fee", align: "right", hideOnNarrow: true, render: (row) => `${formatInteger(row.successWithFee)} of ${formatInteger(row.success)}` },
                    ]}
                  />
                </section>
              </>
            )}

            {s && s.count > 0 && (
              <section aria-labelledby="payouts-title">
                <h2 id="payouts-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
                  Fees on the payouts you received in this period
                </h2>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(13.5rem,1fr))] gap-3">
                  {[
                    ["Payouts", formatInteger(s.count)],
                    ["Gross", s.withBreakdown > 0 ? formatInr(s.gross) : dash],
                    ["Fees", s.withBreakdown > 0 ? formatInr(s.fees) : dash],
                    ["GST on the fees", s.withBreakdown > 0 ? formatInr(s.tax) : dash],
                    ["Paid out", formatInr(s.net)],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-lg border border-line bg-surface p-4">
                      <h3 className="text-sm text-ink-2">{label}</h3>
                      <p className="mt-1 text-[1.75rem] font-semibold leading-9 tracking-tight">{value}</p>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-xs text-muted">From PayU&apos;s settlement report, counted on the day each payout was settled: it can include payments made in an earlier period.</p>
              </section>
            )}

            <details className="rounded-lg border border-line bg-surface px-4 py-3 text-sm">
              <summary className="cursor-pointer font-medium">How this is calculated</summary>
              <dl className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-[14rem_1fr]">
                {[PAYMENTS_DEFINITIONS[3], PAYMENTS_DEFINITIONS[4], PAYMENTS_DEFINITIONS[5], PAYMENTS_DEFINITIONS[8]].map(([term, definition]) => (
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
