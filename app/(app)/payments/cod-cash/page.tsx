import { DataTable } from "@/components/ui/DataTable";
import { KpiCard } from "@/components/ui/KpiCard";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { formatDay } from "@/features/imports/format";
import { dashboardContext } from "@/lib/dashboard/context";
import { formatInr, formatInteger } from "@/lib/format";
import { codAgeing, codByCourier, codCash, oldestWaiting } from "@/lib/metrics/cod-cash";

const dash = "—";

export default async function CodCashPage(props: PageProps<"/payments/cod-cash">) {
  const ctx = await dashboardContext("/payments/cod-cash", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, current } = ctx;
  const header = <DashboardHeader ctx={ctx} path="/payments/cod-cash" importSources={["prozo"]} exportIds={[]} hasData={false} />;
  const [c, ageing, couriers, oldest] = await Promise.all([codCash(user.businessId, current), codAgeing(user.businessId, current), codByCourier(user.businessId, current), oldestWaiting(user.businessId, current)]);

  if (c.parcels === 0 && c.rtoParcels === 0) {
    return (
      <>
        {header}
        <Notice tone="info" title="No cash-on-delivery parcels in this period">Load the Prozo shipments report or connect Prozo, then pick a period with COD pickups.</Notice>
      </>
    );
  }
  const unknown = c.remittedParcels === 0;

  return (
    <>
      {header}
      <div className="flex flex-col gap-8">
        {unknown ? (
          <Notice tone="warning" title="No report loaded says when couriers paid">
            None of the {formatInteger(c.parcels)} delivered COD parcels carries a remittance date, so all of their cash is shown as waiting. Some of it has surely been paid. Load the courier&apos;s COD remittance report (or ask Proship/Prozo for it) and
            the paid part will drop out. Until then, use the age of each parcel: couriers normally pay within about a week to ten days.
          </Notice>
        ) : null}

        <section aria-label="COD cash" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard label="COD cash collected by couriers" unit="inr" polarity="higher_is_better" status="actual" value={c.collected} noComparison />
          <KpiCard label={unknown ? "Not marked paid (all of it)" : "Not yet paid to you"} unit="inr" polarity="lower_is_better" status="actual" value={c.waiting} noComparison />
          <KpiCard label="Marked paid" unit="inr" polarity="higher_is_better" status="actual" value={unknown ? null : c.remitted} reason="No remittance dates loaded" noComparison />
          <KpiCard label="Oldest unpaid parcel, days since delivery" unit="days" polarity="lower_is_better" status="actual" value={c.oldestWaitingDays} reason="No delivery dates" noComparison />
        </section>
        <p className="-mt-4 text-xs text-muted">COD parcels that came back (RTO) collected nothing: {formatInteger(c.rtoParcels)} in this period.</p>

        <section aria-labelledby="age-title">
          <h2 id="age-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">Waiting cash by days since delivery</h2>
          <DataTable
            caption="Delivered COD cash with no remittance date, by age"
            rows={ageing}
            rowKey={(r) => r.bucket}
            empty="Nothing is waiting."
            columns={[
              { key: "b", header: "Waiting for", render: (r) => <span className="font-medium">{r.bucket}</span> },
              { key: "p", header: "Parcels", align: "right", render: (r) => formatInteger(r.parcels) },
              { key: "c", header: "Cash", align: "right", render: (r) => formatInr(r.cash) },
            ]}
          />
        </section>

        <section aria-labelledby="courier-title">
          <h2 id="courier-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">By courier</h2>
          <DataTable
            caption="Waiting COD cash by courier"
            rows={couriers}
            rowKey={(r) => r.courier}
            empty="Nothing is waiting."
            columns={[
              { key: "c", header: "Courier", render: (r) => <span className="font-medium">{r.courier}</span> },
              { key: "p", header: "Parcels", align: "right", render: (r) => formatInteger(r.parcels) },
              { key: "m", header: "Cash", align: "right", render: (r) => formatInr(r.cash) },
              { key: "o", header: "Waiting over 15 days", align: "right", render: (r) => (r.olderThan15 > 0 ? <span className="text-danger">{formatInr(r.olderThan15)}</span> : formatInr(0)) },
              { key: "d", header: "Oldest", align: "right", hideOnNarrow: true, render: (r) => (r.oldestDays === null ? dash : `${r.oldestDays} days`) },
            ]}
          />
        </section>

        <section aria-labelledby="oldest-title">
          <h2 id="oldest-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">Oldest unpaid parcels (take these to the courier)</h2>
          <DataTable
            caption="Oldest delivered COD parcels with no remittance date"
            rows={oldest}
            rowKey={(r) => r.awb}
            empty="Nothing is waiting."
            columns={[
              { key: "a", header: "AWB", render: (r) => <span className="font-medium">{r.awb}</span> },
              { key: "c", header: "Courier", render: (r) => r.courier },
              { key: "d", header: "Delivered", render: (r) => (r.deliveredAt ? formatDay(r.deliveredAt.toISOString().slice(0, 10)) : dash) },
              { key: "g", header: "Days ago", align: "right", render: (r) => (r.ageDays === null ? dash : String(r.ageDays)) },
              { key: "s", header: "State", hideOnNarrow: true, render: (r) => r.state ?? dash },
              { key: "m", header: "Cash", align: "right", render: (r) => formatInr(r.cash) },
            ]}
          />
        </section>
      </div>
    </>
  );
}
