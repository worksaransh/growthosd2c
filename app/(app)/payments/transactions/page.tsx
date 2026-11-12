import { BarList } from "@/components/charts/BarList";
import { DataStatusBadge } from "@/components/ui/DataStatusBadge";
import { DataTable } from "@/components/ui/DataTable";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { KpiGrid } from "@/features/dashboard/KpiGrid";
import { formatWhen } from "@/features/imports/format";
import { PaymentsPage } from "@/features/payments/PaymentsPage";
import { dashboardContext } from "@/lib/dashboard/context";
import { comparedWith } from "@/lib/date-range";
import { formatInr, formatInteger, formatPercent } from "@/lib/format";
import { PAYMENTS_DEFINITIONS } from "@/lib/metrics/definitions";
import { paymentSuccessRate } from "@/lib/metrics/formulas";
import { paymentList, paymentsBy } from "@/lib/metrics/payments";

const dash = "—";
const STATUS_LABEL: Record<string, string> = { success: "Successful", failed: "Failed", cancelled: "Buyer backed out", pending: "Not yet resolved", refunded: "Refunded", chargeback: "Chargeback" };
const RECENT = 25;

export default async function TransactionsPage(props: PageProps<"/payments/transactions">) {
  const ctx = await dashboardContext("/payments/transactions", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, scope, filters, timeZone, current } = ctx;

  return (
    <PaymentsPage
      ctx={ctx}
      path="/payments/transactions"
      exportIds={["payment-transactions", "payment-modes", "payment-settlements"]}
      render={async (data) => {
        const c = data.current;
        const hasPayments = data.covered !== "none" && c.attempts > 0;
        const [modes, recent] = hasPayments ? await Promise.all([paymentsBy(user.businessId, current, "mode"), paymentList(user.businessId, current, { limit: RECENT })]) : [[], []];
        const tiles = data.tiles;

        return (
          <>
            <KpiGrid compareLabel={comparedWith(filters.compare.preset, scope.compare)} items={[tiles.attempts, tiles.success, tiles.collected, tiles.pending, tiles.awaiting, tiles.settled_net]} />

            {hasPayments && c.matchedSuccess < c.success && (
              <Notice tone="warning" title={`${formatInteger(c.success - c.matchedSuccess)} of ${formatInteger(c.success)} successful payments couldn't be tied to a Shopify order`}>
                A payment is tied to its order by the order number the gateway&apos;s report names, or by the payment reference Shopify prints. Those that match neither are still counted here; they show as unmatched in Reconciliation.
              </Notice>
            )}

            {hasPayments && (
              <>
                <div className="grid gap-6 md:grid-cols-2">
                  <section aria-labelledby="status-title" className="rounded-lg border border-line bg-surface p-4">
                    <h2 id="status-title" className="mb-3 text-sm font-semibold">
                      How the attempts ended
                    </h2>
                    <BarList
                      label="Payment attempts by outcome"
                      bars={[
                        { label: STATUS_LABEL.success, value: c.success },
                        { label: STATUS_LABEL.failed, value: c.failed },
                        { label: STATUS_LABEL.cancelled, value: c.cancelled },
                        { label: STATUS_LABEL.pending, value: c.pending },
                        { label: STATUS_LABEL.chargeback, value: c.chargeback },
                        { label: STATUS_LABEL.refunded, value: c.refundedStatus },
                      ].filter((bar) => bar.value > 0)}
                      format={formatInteger}
                    />
                  </section>
                  <section aria-labelledby="mode-title" className="rounded-lg border border-line bg-surface p-4">
                    <h2 id="mode-title" className="mb-3 text-sm font-semibold">
                      Money collected, by how people paid
                    </h2>
                    <BarList label="Collected by payment mode" bars={modes.filter((mode) => mode.successAmount > 0).map((mode) => ({ label: mode.key, value: mode.successAmount, detail: `${formatInteger(mode.success)} payments` }))} format={formatInr} />
                  </section>
                </div>

                <section aria-labelledby="recent-title">
                  <h2 id="recent-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
                    Latest {Math.min(RECENT, c.attempts)} of {formatInteger(c.attempts)} attempts
                  </h2>
                  <DataTable
                    caption="Latest payment attempts"
                    rows={recent}
                    rowKey={(row) => row.gatewayTransactionId}
                    columns={[
                      { key: "at", header: "When", render: (row) => <span className="whitespace-nowrap">{formatWhen(row.at.toISOString(), timeZone)}</span> },
                      { key: "order", header: "Order", render: (row) => row.orderNumber ?? row.orderRef ?? dash },
                      { key: "mode", header: "Mode", hideOnNarrow: true, render: (row) => row.mode ?? dash },
                      { key: "amount", header: "Amount", align: "right", render: (row) => formatInr(row.amount) },
                      { key: "status", header: "Outcome", render: (row) => STATUS_LABEL[row.status] ?? row.status },
                      { key: "fee", header: "Fee", align: "right", hideOnNarrow: true, render: (row) => (row.fee === null ? dash : formatInr(row.fee + (row.tax ?? 0))) },
                      { key: "settled", header: "Paid out", hideOnNarrow: true, render: (row) => (row.settledAt ? formatWhen(row.settledAt.toISOString(), timeZone).split(",")[0] : dash) },
                      { key: "found", header: "In Shopify", hideOnNarrow: true, render: (row) => <DataStatusBadge status={row.matched ? "actual" : row.status === "success" ? "missing" : "calculated"} /> },
                    ]}
                  />
                  <p className="mt-2 text-xs text-muted">
                    Success rate over these: {paymentSuccessRate(c.success, c.failed, c.cancelled) === null ? dash : formatPercent(paymentSuccessRate(c.success, c.failed, c.cancelled)!)}. &quot;In Shopify&quot; says whether the
                    payment could be tied to an order.
                  </p>
                </section>
              </>
            )}

            <details className="rounded-lg border border-line bg-surface px-4 py-3 text-sm">
              <summary className="cursor-pointer font-medium">How this is calculated</summary>
              <dl className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-[14rem_1fr]">
                {[PAYMENTS_DEFINITIONS[0], PAYMENTS_DEFINITIONS[2], PAYMENTS_DEFINITIONS[7], PAYMENTS_DEFINITIONS[8]].map(([term, definition]) => (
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
