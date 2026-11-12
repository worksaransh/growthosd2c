import { BarList } from "@/components/charts/BarList";
import { DataTable } from "@/components/ui/DataTable";
import { AccessDenied } from "@/features/access/AccessDenied";
import { KpiGrid } from "@/features/dashboard/KpiGrid";
import { OperationsPage } from "@/features/operations/OperationsPage";
import { dashboardContext } from "@/lib/dashboard/context";
import { comparedWith } from "@/lib/date-range";
import { formatInr, formatInteger, formatPercent } from "@/lib/format";
import { OPERATIONS_DEFINITIONS } from "@/lib/metrics/definitions";
import { rtoRate } from "@/lib/metrics/formulas";
import { shipmentsBy } from "@/lib/metrics/operations";

const dash = "—";
const show = (value: number | null, format: (value: number) => string) => (value === null ? dash : format(value));
const PAYMENT_LABEL: Record<string, string> = { cod: "Cash on delivery", prepaid: "Paid online", "Not stated": "Not stated" };

export default async function RtoPage(props: PageProps<"/operations/rto">) {
  const ctx = await dashboardContext("/operations/rto", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, scope, filters, current } = ctx;

  return (
    <OperationsPage
      ctx={ctx}
      path="/operations/rto"
      exportIds={["shipping-by-courier", "shipping-by-state", "shipments"]}
      showsRates
      render={async (data) => {
        const c = data.current;
        const hasShipments = data.covered !== "none" && c.shipments > 0;
        const [payments, couriers, states] = hasShipments
          ? await Promise.all([shipmentsBy(user.businessId, current, "payment_type"), shipmentsBy(user.businessId, current, "courier"), shipmentsBy(user.businessId, current, "state", 15)])
          : [[], [], []];
        const byPayment = payments.map((row) => ({ ...row, rate: rtoRate(row.rto, row.delivered) })).filter((row) => row.rate !== null);

        return (
          <>
            <KpiGrid compareLabel={comparedWith(filters.compare.preset, scope.compare)} items={[data.tiles.rto, data.tiles.rto_rate, data.tiles.rto_cost, data.tiles.rto_value]} />

            {hasShipments && (
              <>
                {byPayment.length > 0 && (
                  <section aria-labelledby="payment-title" className="rounded-lg border border-line bg-surface p-4">
                    <h2 id="payment-title" className="mb-3 text-sm font-semibold">
                      RTO rate by how the order was paid for
                    </h2>
                    <BarList
                      label="RTO rate by payment mode"
                      bars={byPayment.map((row) => ({ label: PAYMENT_LABEL[row.key] ?? row.key, value: row.rate!, detail: `${formatInteger(row.rto)} of ${formatInteger(row.delivered + row.rto)} parcels` }))}
                      format={(value) => formatPercent(value)}
                      showShare={false}
                      max={1}
                    />
                  </section>
                )}

                <section aria-labelledby="courier-title">
                  <h2 id="courier-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
                    By courier
                  </h2>
                  <DataTable
                    caption="Returned-to-origin parcels by courier"
                    rows={couriers}
                    rowKey={(row) => row.key}
                    columns={[
                      { key: "courier", header: "Courier", render: (row) => <span className="font-medium">{row.key}</span> },
                      { key: "rto", header: "Returned", align: "right", render: (row) => formatInteger(row.rto) },
                      { key: "rate", header: "RTO rate", align: "right", render: (row) => show(rtoRate(row.rto, row.delivered), formatPercent) },
                      { key: "cost", header: "Their cost", align: "right", hideOnNarrow: true, render: (row) => (row.shipmentsWithCost === 0 ? dash : formatInr(row.rtoCost)) },
                      { key: "value", header: "Order value back", align: "right", hideOnNarrow: true, render: (row) => formatInr(row.rtoValue) },
                    ]}
                  />
                </section>

                <section aria-labelledby="state-title">
                  <h2 id="state-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
                    By state
                  </h2>
                  <DataTable
                    caption="Returned-to-origin parcels by state"
                    rows={states}
                    rowKey={(row) => row.key}
                    columns={[
                      { key: "state", header: "State", render: (row) => <span className="font-medium">{row.key}</span> },
                      { key: "shipments", header: "Shipments", align: "right", render: (row) => formatInteger(row.shipments) },
                      { key: "rto", header: "Returned", align: "right", render: (row) => formatInteger(row.rto) },
                      { key: "rate", header: "RTO rate", align: "right", render: (row) => show(rtoRate(row.rto, row.delivered), formatPercent) },
                      { key: "value", header: "Order value back", align: "right", hideOnNarrow: true, render: (row) => formatInr(row.rtoValue) },
                    ]}
                  />
                </section>
              </>
            )}

            <details className="rounded-lg border border-line bg-surface px-4 py-3 text-sm">
              <summary className="cursor-pointer font-medium">How this is calculated</summary>
              <dl className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-[14rem_1fr]">
                {[OPERATIONS_DEFINITIONS[1], OPERATIONS_DEFINITIONS[3], OPERATIONS_DEFINITIONS[7]].map(([term, definition]) => (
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
