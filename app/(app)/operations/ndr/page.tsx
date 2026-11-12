import { BarList } from "@/components/charts/BarList";
import { DataTable } from "@/components/ui/DataTable";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { KpiGrid } from "@/features/dashboard/KpiGrid";
import { OperationsPage } from "@/features/operations/OperationsPage";
import { dashboardContext } from "@/lib/dashboard/context";
import { comparedWith } from "@/lib/date-range";
import { formatInteger, formatPercent } from "@/lib/format";
import { OPERATIONS_DEFINITIONS } from "@/lib/metrics/definitions";
import { ratio } from "@/lib/metrics/formulas";
import { ndrReasons } from "@/lib/metrics/operations";

const dash = "—";

export default async function NdrPage(props: PageProps<"/operations/ndr">) {
  const ctx = await dashboardContext("/operations/ndr", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, scope, filters, current } = ctx;

  return (
    <OperationsPage
      ctx={ctx}
      path="/operations/ndr"
      exportIds={["shipments", "shipping-by-courier"]}
      showsRates
      render={async (data) => {
        const c = data.current;
        const hasShipments = data.covered !== "none" && c.shipments > 0;
        const reasons = hasShipments && c.ndrShipments > 0 ? await ndrReasons(user.businessId, current) : [];
        const noReasons = reasons.length === 1 && reasons[0].reason === "No reason given";

        return (
          <>
            <KpiGrid
              compareLabel={comparedWith(filters.compare.preset, scope.compare)}
              items={[data.tiles.ndr_shipments, data.tiles.ndr_rate, data.tiles.ndr_delivered, data.tiles.ndr_rto, data.tiles.ndr_open]}
            />

            {hasShipments && c.ndrShipments === 0 && (
              <Notice tone="info" title="No failed delivery attempts in this period">
                Either every parcel was delivered first time, or the imported reports carry no failed-attempt count or reason, in which case this screen can&apos;t see them.
              </Notice>
            )}

            {reasons.length > 0 && (
              <>
                {!noReasons && (
                  <section aria-labelledby="reasons-chart-title" className="rounded-lg border border-line bg-surface p-4">
                    <h2 id="reasons-chart-title" className="mb-3 text-sm font-semibold">
                      Why couriers couldn&apos;t deliver
                    </h2>
                    <BarList label="Parcels by failed-delivery reason" bars={reasons.map((row) => ({ label: row.reason, value: row.shipments }))} format={formatInteger} />
                  </section>
                )}

                <section aria-labelledby="reasons-title">
                  <h2 id="reasons-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
                    How each reason ended
                  </h2>
                  <DataTable
                    caption="Failed-delivery reasons and how those parcels ended"
                    rows={reasons}
                    rowKey={(row) => row.reason}
                    columns={[
                      { key: "reason", header: "Reason", render: (row) => <span className="font-medium">{row.reason}</span> },
                      { key: "shipments", header: "Parcels", align: "right", render: (row) => formatInteger(row.shipments) },
                      { key: "delivered", header: "Then delivered", align: "right", render: (row) => formatInteger(row.delivered) },
                      { key: "rto", header: "Then returned", align: "right", render: (row) => formatInteger(row.rto) },
                      { key: "rate", header: "Returned share", align: "right", hideOnNarrow: true, render: (row) => (ratio(row.rto, row.delivered + row.rto) === null ? dash : formatPercent(ratio(row.rto, row.delivered + row.rto)!)) },
                      { key: "open", header: "Still open", align: "right", hideOnNarrow: true, render: (row) => formatInteger(row.open) },
                    ]}
                  />
                </section>
              </>
            )}

            <details className="rounded-lg border border-line bg-surface px-4 py-3 text-sm">
              <summary className="cursor-pointer font-medium">How this is calculated</summary>
              <dl className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-[14rem_1fr]">
                {[OPERATIONS_DEFINITIONS[1], OPERATIONS_DEFINITIONS[4]].map(([term, definition]) => (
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
