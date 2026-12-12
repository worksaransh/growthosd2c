import { DataTable } from "@/components/ui/DataTable";
import { KpiCard } from "@/components/ui/KpiCard";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { formatDay } from "@/features/imports/format";
import { dashboardContext } from "@/lib/dashboard/context";
import { formatDays, formatInr, formatInteger, formatPercent } from "@/lib/format";
import { DEFAULT_SLA_DAYS, SLA_DAYS, slaBy, slaTotals, stuckParcels, type SlaRow } from "@/lib/metrics/sla";

const dash = "—";
const onTime = (r: Pick<SlaRow, "delivered" | "onTime">) => (r.delivered > 0 ? formatPercent(r.onTime / r.delivered) : dash);

export default async function SlaPage(props: PageProps<"/operations/sla">) {
  const ctx = await dashboardContext("/operations/sla", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, current } = ctx;
  const header = <DashboardHeader ctx={ctx} path="/operations/sla" importSources={["prozo"]} exportIds={[]} hasData={false} />;
  const [t, couriers, zones, stuck] = await Promise.all([slaTotals(user.businessId, current), slaBy(user.businessId, current, "courier"), slaBy(user.businessId, current, "zone"), stuckParcels(user.businessId, current)]);

  if (t.parcels === 0) {
    return (
      <>
        {header}
        <Notice tone="info" title="No parcels in this period">Load the Prozo shipments report or connect Prozo, then pick a period with pickups.</Notice>
      </>
    );
  }

  return (
    <>
      {header}
      <div className="flex flex-col gap-8">
        <Notice tone="info" title="The promised days are an assumption">
          Parcels are judged against typical courier promises, pickup to delivery: {Object.entries(SLA_DAYS).map(([zone, days]) => `${zone.toLowerCase()} ${days}`).join(", ")} days (any other zone {DEFAULT_SLA_DAYS}). They are not read from your contract, so use the
          trend and the comparison between couriers more than the exact percentage. Only delivered parcels with both dates are judged.
        </Notice>

        <section aria-label="Delivery promise" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard label="Delivered within promise" unit="percent" polarity="higher_is_better" status="calculated" value={t.delivered ? t.onTime / t.delivered : null} reason="No delivered parcels with dates" noComparison />
          <KpiCard label="Typical delivery time" unit="days" polarity="lower_is_better" status="actual" value={t.medianDays} reason="No delivered parcels with dates" noComparison />
          <KpiCard label="Slowest tenth took" unit="days" polarity="lower_is_better" status="actual" value={t.p90Days} reason="No delivered parcels with dates" noComparison />
          <KpiCard label="Late, still on the way" unit="integer" polarity="lower_is_better" status="actual" value={t.late} noComparison />
        </section>

        {[
          { id: "courier", title: "By courier", rows: couriers, label: "Courier" },
          { id: "zone", title: "By zone", rows: zones, label: "Zone" },
        ].map((s) => (
          <section key={s.id} aria-labelledby={`${s.id}-title`}>
            <h2 id={`${s.id}-title`} className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">{s.title}</h2>
            <DataTable
              caption={`Delivery promise ${s.title.toLowerCase()}`}
              rows={s.rows}
              rowKey={(r) => r.key}
              columns={[
                { key: "k", header: s.label, render: (r) => <span className="font-medium">{r.key}</span> },
                { key: "p", header: "Parcels", align: "right", render: (r) => formatInteger(r.parcels) },
                { key: "o", header: "Within promise", align: "right", render: (r) => onTime(r) },
                { key: "m", header: "Typical", align: "right", render: (r) => (r.medianDays === null ? dash : formatDays(r.medianDays)) },
                { key: "n", header: "Slowest tenth", align: "right", hideOnNarrow: true, render: (r) => (r.p90Days === null ? dash : formatDays(r.p90Days)) },
                { key: "l", header: "Late now", align: "right", render: (r) => (r.late > 0 ? <span className="text-danger">{formatInteger(r.late)}</span> : "0") },
              ]}
            />
          </section>
        ))}

        <section aria-labelledby="stuck-title">
          <h2 id="stuck-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">Late and still on the way (oldest first)</h2>
          <DataTable
            caption="Parcels past their promised days that have not been delivered"
            rows={stuck}
            rowKey={(r) => r.awb}
            empty="No parcel is past its promise."
            columns={[
              { key: "a", header: "AWB", render: (r) => <span className="font-medium">{r.awb}</span> },
              { key: "c", header: "Courier", render: (r) => r.courier },
              { key: "z", header: "Zone", hideOnNarrow: true, render: (r) => r.zone ?? dash },
              { key: "s", header: "Status", render: (r) => (r.status === "ndr" ? "Failed delivery" : "On the way") },
              { key: "d", header: "Picked up", render: (r) => formatDay(r.shippedAt.toISOString().slice(0, 10)) },
              { key: "g", header: "Days out / promised", align: "right", render: (r) => `${r.ageDays} / ${r.targetDays}` },
              { key: "v", header: "Value", align: "right", hideOnNarrow: true, render: (r) => (r.value === null ? dash : formatInr(r.value)) },
            ]}
          />
        </section>
      </div>
    </>
  );
}
