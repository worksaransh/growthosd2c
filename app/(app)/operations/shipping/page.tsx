import { BarList } from "@/components/charts/BarList";
import { LineChart } from "@/components/charts/LineChart";
import { coveredCompare, coveredPoints } from "@/components/charts/points";
import { DataTable } from "@/components/ui/DataTable";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { KpiGrid } from "@/features/dashboard/KpiGrid";
import { OperationsPage } from "@/features/operations/OperationsPage";
import { dashboardContext } from "@/lib/dashboard/context";
import { comparedWith } from "@/lib/date-range";
import { formatDays, formatInr, formatInteger, formatPercent } from "@/lib/format";
import { OPERATIONS_DEFINITIONS } from "@/lib/metrics/definitions";
import { costPerShipment, rtoRate } from "@/lib/metrics/formulas";
import { shipmentsBy, shipmentsByDay } from "@/lib/metrics/operations";

const dash = "—";
const show = (value: number | null, format: (value: number) => string) => (value === null ? dash : format(value));

export default async function ShippingPage(props: PageProps<"/operations/shipping">) {
  const ctx = await dashboardContext("/operations/shipping", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, scope, filters, timeZone, current, previous } = ctx;

  return (
    <OperationsPage
      ctx={ctx}
      path="/operations/shipping"
      exportIds={["shipments", "shipping-by-courier", "shipping-by-state"]}
      render={async (data) => {
        const c = data.current;
        const hasShipments = data.covered !== "none" && c.shipments > 0;
        const [daily, previousDaily, couriers, zones, states] = hasShipments
          ? await Promise.all([
              shipmentsByDay(user.businessId, current, scope.range, timeZone),
              shipmentsByDay(user.businessId, previous, scope.compare, timeZone),
              shipmentsBy(user.businessId, current, "courier"),
              shipmentsBy(user.businessId, current, "zone"),
              shipmentsBy(user.businessId, current, "state", 12),
            ])
          : [[], [], [], [], []];
        const points = coveredPoints(daily, data.coverage, (day) => day.shipments);
        const compare = coveredCompare(previousDaily, points, data.coverage, (day) => day.shipments);

        return (
          <>
            <KpiGrid
              compareLabel={comparedWith(filters.compare.preset, scope.compare)}
              items={[data.tiles.shipments, data.tiles.shipping_cost, data.tiles.cost_per_shipment, data.tiles.cost_share, data.tiles.avg_delivery_days, data.tiles.still_on_the_way]}
            />
            {hasShipments && c.shipmentsWithCost < c.shipments && (
              <Notice tone="warning" title={`Charges are known for ${formatInteger(c.shipmentsWithCost)} of ${formatInteger(c.shipments)} parcels`}>
                {c.shipmentsWithCost === 0
                  ? "The imported reports carry no shipping charges, so there is no cost figure."
                  : "The cost figures cover only the parcels whose report carried a charge; the rest are not counted as free."}
              </Notice>
            )}

            {hasShipments && (
              <>
                <section aria-labelledby="by-day-title">
                  <h2 id="by-day-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
                    Parcels picked up by day
                  </h2>
                  <div className="rounded-lg border border-line bg-surface p-4">
                    <LineChart label="Parcels picked up by day" points={points} compare={compare} format={(value) => formatInteger(value)} />
                  </div>
                </section>

                <div className="grid gap-6 md:grid-cols-2">
                  <section aria-labelledby="status-title" className="rounded-lg border border-line bg-surface p-4">
                    <h2 id="status-title" className="mb-3 text-sm font-semibold">
                      Where the parcels stand
                    </h2>
                    <BarList
                      label="Parcels by status"
                      bars={[
                        { label: "Delivered", value: c.delivered },
                        { label: "Still on the way", value: c.inTransit },
                        { label: "Failed delivery attempt now", value: c.ndr },
                        { label: "Returned to origin", value: c.rto },
                        { label: "Cancelled", value: c.cancelled },
                        { label: "Lost", value: c.lost },
                      ].filter((bar) => bar.value > 0)}
                      format={formatInteger}
                    />
                  </section>
                  <section aria-labelledby="zone-title" className="rounded-lg border border-line bg-surface p-4">
                    <h2 id="zone-title" className="mb-3 text-sm font-semibold">
                      Shipping cost by zone
                    </h2>
                    <BarList
                      label="Shipping cost by zone"
                      bars={zones.filter((zone) => zone.shipmentsWithCost > 0).map((zone) => ({ label: zone.key, value: zone.cost, detail: `${formatInteger(zone.shipments)} parcels` }))}
                      format={formatInr}
                    />
                  </section>
                </div>

                <section aria-labelledby="courier-title">
                  <h2 id="courier-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
                    By courier
                  </h2>
                  <DataTable
                    caption="Shipments and shipping cost by courier"
                    rows={couriers}
                    rowKey={(row) => row.key}
                    columns={[
                      { key: "courier", header: "Courier", render: (row) => <span className="font-medium">{row.key}</span> },
                      { key: "shipments", header: "Shipments", align: "right", render: (row) => formatInteger(row.shipments) },
                      { key: "cost", header: "Cost", align: "right", render: (row) => (row.shipmentsWithCost === 0 ? dash : formatInr(row.cost)) },
                      { key: "per", header: "Per shipment", align: "right", hideOnNarrow: true, render: (row) => show(costPerShipment(row.cost, row.shipmentsWithCost), formatInr) },
                      { key: "days", header: "Delivery time", align: "right", hideOnNarrow: true, render: (row) => show(row.avgDeliveryDays, formatDays) },
                      { key: "rto", header: "RTO rate", align: "right", render: (row) => show(rtoRate(row.rto, row.delivered), formatPercent) },
                    ]}
                  />
                </section>

                <section aria-labelledby="state-title">
                  <h2 id="state-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
                    Biggest states
                  </h2>
                  <DataTable
                    caption="Shipments and shipping cost by state"
                    rows={states}
                    rowKey={(row) => row.key}
                    columns={[
                      { key: "state", header: "State", render: (row) => <span className="font-medium">{row.key}</span> },
                      { key: "shipments", header: "Shipments", align: "right", render: (row) => formatInteger(row.shipments) },
                      { key: "cost", header: "Cost", align: "right", render: (row) => (row.shipmentsWithCost === 0 ? dash : formatInr(row.cost)) },
                      { key: "per", header: "Per shipment", align: "right", hideOnNarrow: true, render: (row) => show(costPerShipment(row.cost, row.shipmentsWithCost), formatInr) },
                      { key: "days", header: "Delivery time", align: "right", hideOnNarrow: true, render: (row) => show(row.avgDeliveryDays, formatDays) },
                    ]}
                  />
                </section>
              </>
            )}

            <details className="rounded-lg border border-line bg-surface px-4 py-3 text-sm">
              <summary className="cursor-pointer font-medium">How this is calculated</summary>
              <dl className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-[14rem_1fr]">
                {[OPERATIONS_DEFINITIONS[0], OPERATIONS_DEFINITIONS[5], OPERATIONS_DEFINITIONS[6]].map(([term, definition]) => (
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
