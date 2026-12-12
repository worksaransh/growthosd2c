import { DataTable } from "@/components/ui/DataTable";
import { KpiCard } from "@/components/ui/KpiCard";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { formatDay } from "@/features/imports/format";
import { dashboardContext } from "@/lib/dashboard/context";
import { formatInr, formatInteger, formatPercent } from "@/lib/format";
import { draftSummary, hasDrafts, lossesSummary, lostParcels, openDrafts } from "@/lib/metrics/returns-losses";

const dash = "—";
const rate = (a: number, b: number) => (b > 0 ? formatPercent(a / b) : dash);

export default async function ReturnsLossesPage(props: PageProps<"/operations/returns-losses">) {
  const ctx = await dashboardContext("/operations/returns-losses", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, current } = ctx;
  const header = <DashboardHeader ctx={ctx} path="/operations/returns-losses" importSources={["shopify", "prozo"]} exportIds={[]} hasData={false} />;
  const [l, lost, d, open, anyDrafts] = await Promise.all([
    lossesSummary(user.businessId, current), lostParcels(user.businessId, current), draftSummary(user.businessId, current), openDrafts(user.businessId, current), hasDrafts(user.businessId),
  ]);
  return (
    <>
      {header}
      <div className="flex flex-col gap-8">
        <section aria-label="Returns and losses" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard label="RTO parcels (returned to origin)" unit="integer" polarity="lower_is_better" status="actual" value={l.rto} noComparison />
          <KpiCard label="RTO rate" unit="percent" polarity="lower_is_better" status="calculated" value={l.parcels ? l.rto / l.parcels : null} reason="No parcels in this period" noComparison />
          <KpiCard label="Order value sent back (RTO)" unit="inr" polarity="lower_is_better" status="actual" value={l.rtoValue} noComparison />
          <KpiCard label="Return freight paid" unit="inr" polarity="lower_is_better" status="actual" value={l.rtoCost} reason="Not in the loaded file" noComparison />
          <KpiCard label="Lost parcels" unit="integer" polarity="lower_is_better" status="actual" value={l.lost} noComparison />
          <KpiCard label="Value of lost parcels" unit="inr" polarity="lower_is_better" status="actual" value={l.lostValue} noComparison />
          <KpiCard label="Cancelled orders" unit="integer" polarity="lower_is_better" status="actual" value={l.cancelledOrders} noComparison />
          <KpiCard label="Refunded orders (customer returns)" unit="integer" polarity="lower_is_better" status="actual" value={l.refundedOrders} noComparison />
        </section>
        <Notice tone="info" title="What counts as a customer return here">
          Orders Shopify shows as refunded ({formatInteger(l.refundedOrders)} orders, {formatInr(l.refundedValue)}, {rate(l.refundedOrders, l.orders)} of orders). A buyer sending a delivered parcel back through the courier&apos;s reverse pickup is not in any file loaded yet: it needs Proship&apos;s reverse-shipment report or API (see docs/api-integration.md).
        </Notice>
        <section aria-labelledby="lost-title">
          <h2 id="lost-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">Lost parcels (raise a claim with the courier)</h2>
          <DataTable
            caption="Parcels marked lost"
            rows={lost}
            rowKey={(r) => r.awb}
            empty="No parcel is marked lost in this period."
            columns={[
              { key: "a", header: "AWB", render: (r) => <span className="font-medium">{r.awb}</span> },
              { key: "c", header: "Courier", render: (r) => r.courier },
              { key: "d", header: "Picked up", render: (r) => (r.shippedAt ? formatDay(r.shippedAt.toISOString().slice(0, 10)) : dash) },
              { key: "v", header: "Value", align: "right", render: (r) => (r.value === null ? dash : formatInr(r.value)) },
              { key: "p", header: "Payment", hideOnNarrow: true, render: (r) => (r.payment ?? dash).toUpperCase() },
              { key: "s", header: "State", hideOnNarrow: true, render: (r) => r.state ?? dash },
            ]}
          />
        </section>
        <section aria-labelledby="draft-title">
          <h2 id="draft-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">Draft orders</h2>
          {!anyDrafts ? (
            <Notice tone="warning" title="Draft orders are not loaded yet">
              Add the read_draft_orders permission to each store&apos;s Shopify app, then run a sync from Connections. Nothing is estimated in the meantime.
            </Notice>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <KpiCard label="Drafts made" unit="integer" polarity="neutral" status="actual" value={d.drafts} noComparison />
                <KpiCard label="Became orders" unit="percent" polarity="higher_is_better" status="calculated" value={d.drafts ? d.completed / d.drafts : null} reason="No drafts" noComparison />
                <KpiCard label="Still open" unit="integer" polarity="lower_is_better" status="actual" value={d.open} noComparison />
                <KpiCard label="Value still open" unit="inr" polarity="lower_is_better" status="actual" value={d.openValue} noComparison />
              </div>
              <DataTable
                caption="Open draft orders, largest first"
                rows={open}
                rowKey={(r) => r.name}
                empty="No open drafts."
                columns={[
                  { key: "n", header: "Draft", render: (r) => <span className="font-medium">{r.name}</span> },
                  { key: "s", header: "Status", render: (r) => (r.status === "INVOICE_SENT" ? "Invoice sent" : "Open") },
                  { key: "d", header: "Made", render: (r) => formatDay(r.createdAt.toISOString().slice(0, 10)) },
                  { key: "t", header: "Value", align: "right", render: (r) => formatInr(Number(r.total)) },
                  { key: "g", header: "Tags", hideOnNarrow: true, render: (r) => r.tags ?? dash },
                ]}
              />
            </div>
          )}
        </section>
      </div>
    </>
  );
}
