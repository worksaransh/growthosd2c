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
import { ndrCut, ndrReasonGroups, openNdrQueue, type CutRow } from "@/lib/metrics/ndr-insight";
import { ndrReasons } from "@/lib/metrics/operations";

const dash = "—";

function cutTable(caption: string, first: string, rows: CutRow[]) {
  return (
    <DataTable
      caption={caption}
      rows={rows}
      rowKey={(r) => r.key}
      columns={[
        { key: "k", header: first, render: (r) => <span className="font-medium">{r.key}</span> },
        { key: "parcels", header: "Parcels", align: "right", render: (r) => formatInteger(r.parcels) },
        { key: "ndr", header: "Failed delivery", align: "right", render: (r) => formatInteger(r.withNdr) },
        { key: "rate", header: "Failed share", align: "right", render: (r) => (ratio(r.withNdr, r.parcels) === null ? dash : formatPercent(ratio(r.withNdr, r.parcels)!)) },
        { key: "rto", header: "Then returned", align: "right", hideOnNarrow: true, render: (r) => (ratio(r.ndrRto, r.withNdr) === null ? dash : formatPercent(ratio(r.ndrRto, r.withNdr)!)) },
      ]}
    />
  );
}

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
        const [groups, byCourier, byPayment, byState, queue] = hasShipments && c.ndrShipments > 0
          ? await Promise.all([ndrReasonGroups(user.businessId, current), ndrCut(user.businessId, current, "courier"), ndrCut(user.businessId, current, "payment"), ndrCut(user.businessId, current, "state", 10), openNdrQueue(user.businessId, current)])
          : [[], [], [], [], []] as [never[], CutRow[], CutRow[], CutRow[], never[]];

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

            {groups.length > 0 && !noReasons && (
              <section aria-labelledby="groups-title" className="rounded-lg border border-line bg-surface p-4">
                <h2 id="groups-title" className="mb-1 text-sm font-semibold">What went wrong, in plain groups</h2>
                <p className="mb-3 text-xs text-muted">The couriers&apos; own wording, folded together: three spellings of &ldquo;refused&rdquo; are one group here.</p>
                <BarList label="Failed-delivery parcels by reason group" bars={groups.map((g) => ({ label: g.group, value: g.shipments }))} format={formatInteger} />
                <p className="mt-3 text-xs text-ink-2">
                  {(() => { const top = groups[0]; const share = ratio(top.rto, top.delivered + top.rto); return share === null ? "" : `${top.group} is the biggest group, and ${formatPercent(share)} of those parcels that have finished ended as a return.`; })()}
                </p>
              </section>
            )}

            {byCourier.length > 0 && (
              <div className="grid gap-6 lg:grid-cols-2">
                <section aria-labelledby="cut-courier-title">
                  <h2 id="cut-courier-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">By courier</h2>
                  {cutTable("Failed deliveries by courier company", "Courier", byCourier)}
                </section>
                <section aria-labelledby="cut-pay-title">
                  <h2 id="cut-pay-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">Cash on delivery or prepaid</h2>
                  {cutTable("Failed deliveries by payment type", "Payment", byPayment)}
                </section>
              </div>
            )}

            {byState.length > 0 && (
              <section aria-labelledby="cut-state-title">
                <h2 id="cut-state-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">Where it fails most (states with 5+ parcels)</h2>
                {cutTable("Failed deliveries by state", "State", byState)}
              </section>
            )}

            {queue.length > 0 && (
              <section aria-labelledby="queue-title">
                <h2 id="queue-title" className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">Chase today: failed and still open</h2>
                <p className="mb-3 text-xs text-muted">Parcels with a failed attempt that are still moving, most attempts first. Call the buyer or ask the courier to re-attempt before they go back.</p>
                <DataTable
                  caption="Open parcels with failed delivery attempts"
                  rows={queue}
                  rowKey={(r) => r.awb}
                  columns={[
                    { key: "awb", header: "Parcel", render: (r) => <span className="font-medium">{r.orderRef ? `#${r.orderRef}` : r.awb}</span> },
                    { key: "where", header: "Where", render: (r) => [r.city, r.state].filter(Boolean).join(", ") || dash },
                    { key: "group", header: "Why", render: (r) => r.group },
                    { key: "att", header: "Attempts", align: "right", render: (r) => formatInteger(r.attempts) },
                    { key: "days", header: "Days out", align: "right", render: (r) => formatInteger(r.days) },
                    { key: "pay", header: "Payment", hideOnNarrow: true, render: (r) => r.paymentType?.toUpperCase() ?? dash },
                    { key: "courier", header: "Courier", hideOnNarrow: true, render: (r) => r.courier.split("_")[0] },
                  ]}
                />
              </section>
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
