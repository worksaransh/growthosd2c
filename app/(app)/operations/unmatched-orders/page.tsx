import { DataTable } from "@/components/ui/DataTable";
import { KpiCard } from "@/components/ui/KpiCard";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { formatDay } from "@/features/imports/format";
import { dashboardContext } from "@/lib/dashboard/context";
import { formatInr, formatInteger } from "@/lib/format";
import { shipmentCoverage } from "@/lib/metrics/operations";
import { unmatchedOrders, SHIPPING_TEXT } from "@/lib/metrics/unmatched-orders";

const PATH = "/operations/unmatched-orders";
const LIMIT = 500;
const MODE = { cod: "COD", prepaid: "Prepaid" } as const;

export default async function UnmatchedOrdersPage(props: PageProps<"/operations/unmatched-orders">) {
  const ctx = await dashboardContext(PATH, props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, current, timeZone, scope } = ctx;
  const header = <DashboardHeader ctx={ctx} path={PATH} importSources={["shopify", "prozo"]} exportIds={[]} hasData={false} />;
  const parcels = await shipmentCoverage(user.businessId, timeZone);

  if (parcels === null) {
    return (
      <>
        {header}
        <Notice tone="warning" title="No courier report is imported yet">
          Without one, every order is without a parcel, so nothing can be said about which came back. Import a shipments report (or connect a courier) and this list shows the orders it doesn&apos;t reach.
        </Notice>
      </>
    );
  }

  const r = await unmatchedOrders(user.businessId, current, LIMIT);
  const reportEnds = parcels.to;
  const afterReport = scope.range.to > reportEnds;

  return (
    <>
      {header}
      <div className="flex flex-col gap-8">
        <Notice tone="info" title="Why this list matters for the RTO figure">
          The P&amp;L takes an order out of revenue only when a courier report shows its parcel came back. An order with no parcel in any report can&apos;t be known to have come back, so the RTO loss on the P&amp;L is a minimum, and
          the true loss is this much higher only if some of these did return. An order is tied to a parcel by the order number or Shopify id the report names, or by the tracking number Shopify holds; nothing is matched by amount, name or date, so
          an order can sit here even if its parcel is in the report under a different reference. The courier report you have covers pickups from {formatDay(parcels.from)} to {formatDay(reportEnds)}
          {afterReport ? ", so orders after that date are expected to be here" : ""}.
        </Notice>

        <section aria-label="Orders with no parcel" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard label="Orders with no parcel" unit="integer" polarity="lower_is_better" status="calculated" value={r.orders} noComparison />
          <KpiCard label="Their net revenue" unit="inr" polarity="neutral" status="calculated" value={r.netRevenue} noComparison />
          <KpiCard label="COD orders" unit="integer" polarity="lower_is_better" status="calculated" value={r.byPayment.cod.orders} noComparison />
          <KpiCard label="Prepaid orders" unit="integer" polarity="neutral" status="calculated" value={r.byPayment.prepaid.orders} noComparison />
        </section>
        {r.byPayment.unknown.orders > 0 && (
          <p className="text-sm text-ink-2">
            {formatInteger(r.byPayment.unknown.orders)} more {r.byPayment.unknown.orders === 1 ? "order has" : "orders have"} no payment mode on record ({formatInr(r.byPayment.unknown.netRevenue)}): shown as not known, never as prepaid or COD.
          </p>
        )}

        {r.orders === 0 ? (
          <Notice tone="success" title="Every order that stood in this period has a parcel in the report">The RTO figure sees all of them.</Notice>
        ) : (
          <section aria-labelledby="unmatched-title">
            <h2 id="unmatched-title" className="mb-3 text-base font-semibold">Orders with no parcel, oldest first</h2>
            {r.orders > r.rows.length && <p className="mb-2 text-sm text-ink-2">Showing the oldest {formatInteger(r.rows.length)} of {formatInteger(r.orders)}. The totals above cover all of them.</p>}
            <DataTable
              caption="Orders that stood with no parcel in any courier report"
              rows={r.rows}
              rowKey={(row) => row.shopifyOrderId}
              columns={[
                { key: "o", header: "Order", render: (row) => <span className="font-medium">{row.orderNumber}</span> },
                { key: "d", header: "Placed", render: (row) => formatDay(row.orderDate.toISOString().slice(0, 10)) },
                { key: "a", header: "Age", align: "right", render: (row) => `${formatInteger(row.ageDays)} ${row.ageDays === 1 ? "day" : "days"}` },
                { key: "p", header: "Payment", render: (row) => (row.paymentMode ? MODE[row.paymentMode] : "Not known") },
                { key: "v", header: "Net revenue", align: "right", render: (row) => formatInr(row.netRevenue) },
                { key: "s", header: "What Shopify says", hideOnNarrow: true, render: (row) => SHIPPING_TEXT[row.shipping] },
                { key: "t", header: "Tracking number", hideOnNarrow: true, render: (row) => row.trackingNumbers ?? "—" },
              ]}
            />
          </section>
        )}
      </div>
    </>
  );
}
