import { DataTable } from "@/components/ui/DataTable";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { KpiGrid } from "@/features/dashboard/KpiGrid";
import { OperationsPage } from "@/features/operations/OperationsPage";
import { dashboardContext } from "@/lib/dashboard/context";
import { comparedWith } from "@/lib/date-range";
import { formatDays, formatInr, formatInteger, formatPercent } from "@/lib/format";
import { OPERATIONS_DEFINITIONS } from "@/lib/metrics/definitions";
import { deliveryRate, ndrRate, rtoRate } from "@/lib/metrics/formulas";
import { shipmentsBy } from "@/lib/metrics/operations";

const dash = "—";
const show = (value: number | null, format: (value: number) => string) => (value === null ? dash : format(value));

export default async function DeliveryPage(props: PageProps<"/operations/delivery">) {
  const ctx = await dashboardContext("/operations/delivery", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, scope, filters, current } = ctx;

  return (
    <OperationsPage
      ctx={ctx}
      path="/operations/delivery"
      exportIds={["shipping-by-courier", "shipping-by-state", "shipments"]}
      showsRates
      render={async (data) => {
        const c = data.current;
        const hasShipments = data.covered !== "none" && c.shipments > 0;
        const [couriers, states] = hasShipments ? await Promise.all([shipmentsBy(user.businessId, current, "courier"), shipmentsBy(user.businessId, current, "state", 15)]) : [[], []];
        const hasCod = c.codShipments > 0;

        return (
          <>
            <KpiGrid
              compareLabel={comparedWith(filters.compare.preset, scope.compare)}
              items={[data.tiles.delivered, data.tiles.delivery_rate, data.tiles.avg_delivery_days, data.tiles.median_delivery_days, data.tiles.still_on_the_way, data.tiles.journeys_ended]}
            />

            {hasShipments && (
              <>
                <section aria-labelledby="courier-title">
                  <h2 id="courier-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
                    Courier performance
                  </h2>
                  <DataTable
                    caption="Delivery performance by courier"
                    rows={couriers}
                    rowKey={(row) => row.key}
                    columns={[
                      { key: "courier", header: "Courier", render: (row) => <span className="font-medium">{row.key}</span> },
                      { key: "shipments", header: "Shipments", align: "right", render: (row) => formatInteger(row.shipments) },
                      { key: "rate", header: "Delivery rate", align: "right", render: (row) => show(deliveryRate(row.delivered, row.rto), formatPercent) },
                      { key: "days", header: "Delivery time", align: "right", render: (row) => show(row.avgDeliveryDays, formatDays) },
                      { key: "ndr", header: "Failed attempts", align: "right", hideOnNarrow: true, render: (row) => show(ndrRate(row.ndrShipments, row.shipments, row.cancelled), formatPercent) },
                      { key: "rto", header: "RTO rate", align: "right", hideOnNarrow: true, render: (row) => show(rtoRate(row.rto, row.delivered), formatPercent) },
                    ]}
                  />
                </section>

                <section aria-labelledby="state-title">
                  <h2 id="state-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
                    Biggest states
                  </h2>
                  <DataTable
                    caption="Delivery performance by state"
                    rows={states}
                    rowKey={(row) => row.key}
                    columns={[
                      { key: "state", header: "State", render: (row) => <span className="font-medium">{row.key}</span> },
                      { key: "shipments", header: "Shipments", align: "right", render: (row) => formatInteger(row.shipments) },
                      { key: "rate", header: "Delivery rate", align: "right", render: (row) => show(deliveryRate(row.delivered, row.rto), formatPercent) },
                      { key: "days", header: "Delivery time", align: "right", render: (row) => show(row.avgDeliveryDays, formatDays) },
                      { key: "rto", header: "RTO rate", align: "right", hideOnNarrow: true, render: (row) => show(rtoRate(row.rto, row.delivered), formatPercent) },
                    ]}
                  />
                </section>
              </>
            )}

            {hasShipments && hasCod && (
              <section aria-labelledby="cod-title">
                <h2 id="cod-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
                  Cash on delivery
                </h2>
                <KpiGrid compareLabel={comparedWith(filters.compare.preset, scope.compare)} items={[data.tiles.cod_collected, data.tiles.cod_remitted, data.tiles.cod_pending]} />
                {c.codCollected > 0 && c.codRemitted === 0 && (
                  <div className="mt-3">
                    <Notice tone="info" title="No cash on delivery shows as paid back">
                      Either the courier hasn&apos;t paid it yet, or the imported reports don&apos;t carry a remittance date. Until they do, the whole amount reads as still owed to you ({formatInr(c.codCollected)}).
                    </Notice>
                  </div>
                )}
              </section>
            )}

            <details className="rounded-lg border border-line bg-surface px-4 py-3 text-sm">
              <summary className="cursor-pointer font-medium">How this is calculated</summary>
              <dl className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-[14rem_1fr]">
                {[OPERATIONS_DEFINITIONS[1], OPERATIONS_DEFINITIONS[2], OPERATIONS_DEFINITIONS[5], OPERATIONS_DEFINITIONS[8]].map(([term, definition]) => (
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
