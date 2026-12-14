import { DataTable } from "@/components/ui/DataTable";
import { KpiCard } from "@/components/ui/KpiCard";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { formatDay } from "@/features/imports/format";
import { dashboardContext } from "@/lib/dashboard/context";
import { formatInr, formatInteger } from "@/lib/format";
import { duplicateOrders, type DuplicateRow } from "@/lib/metrics/duplicate-orders";
import { windowOf } from "@/lib/metrics/period";

const dash = "—";
const STATE: Record<DuplicateRow["state"], string> = { cancelled: "Already cancelled", not_shipped: "Not shipped: can still be cancelled", shipped: "Shipped" };

export default async function DuplicateOrdersPage(props: PageProps<"/operations/duplicate-orders">) {
  const ctx = await dashboardContext("/operations/duplicate-orders", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, scope, timeZone } = ctx;
  const header = <DashboardHeader ctx={ctx} path="/operations/duplicate-orders" importSources={["shopify"]} exportIds={[]} hasData={false} />;
  const d = await duplicateOrders(user.businessId, windowOf(scope.range, timeZone));
  const canSeeBuyers = ctx.granted.has("view.customers");

  return (
    <>
      {header}
      <div className="flex flex-col gap-8">
        <Notice tone="info" title="Orders that look placed twice">
          The same buyer, the same amount, a short time apart. <strong>Likely</strong> is the same items within an hour (a double click on Pay, a retry); <strong>possible</strong> is the same amount within a day with different
          items or a longer gap, which can be a real second order. The earlier order is treated as the real one. Nothing is cancelled or changed from here: check the pair in Shopify, then cancel the extra before it ships.
        </Notice>

        <section aria-label="Duplicate order totals" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard label="Likely duplicates" unit="integer" polarity="lower_is_better" status="calculated" value={d.likely} noComparison />
          <KpiCard label="Possible duplicates" unit="integer" polarity="lower_is_better" status="calculated" value={d.possible} noComparison />
          <KpiCard label="Extra order value, not cancelled" unit="inr" polarity="lower_is_better" status="calculated" value={d.extraValue} noComparison />
          <KpiCard label="Still cancellable (not shipped)" unit="integer" polarity="lower_is_better" status="calculated" value={d.stillCancellable} noComparison />
        </section>

        {d.rows.length === 0 ? (
          <Notice tone="info" title="No duplicate orders in this period">No buyer placed the same amount twice within a day.</Notice>
        ) : (
          <DataTable
            caption="Pairs of orders from the same buyer with the same amount, newest first"
            rows={d.rows}
            rowKey={(r) => r.extraNumber}
            columns={[
              { key: "extra", header: "Extra order", render: (r) => <span className="font-medium">{r.extraNumber}</span> },
              { key: "kept", header: "Kept order", render: (r) => r.keptNumber },
              { key: "tier", header: "Match", render: (r) => (r.tier === "likely" ? "Likely" : "Possible") },
              { key: "gap", header: "Apart", align: "right", render: (r) => (r.gapMinutes < 120 ? `${r.gapMinutes} min` : `${Math.round(r.gapMinutes / 60)} h`) },
              { key: "total", header: "Amount", align: "right", render: (r) => formatInr(r.total) },
              { key: "items", header: "Same items", hideOnNarrow: true, render: (r) => (r.sameItems ? "Yes" : "No") },
              { key: "pay", header: "Payment", hideOnNarrow: true, render: (r) => r.paymentType ?? dash },
              { key: "when", header: "Placed", hideOnNarrow: true, render: (r) => formatDay(r.placedAt.toISOString().slice(0, 10)) },
              { key: "who", header: "Buyer", hideOnNarrow: true, render: (r) => (canSeeBuyers ? (r.customer ?? dash) : dash) },
              { key: "state", header: "Now", render: (r) => STATE[r.state] },
            ]}
          />
        )}
        {d.notChecked > 0 && <p className="text-xs text-muted">{formatInteger(d.notChecked)} orders have no customer on them (no email or phone), so they could not be checked for a twin.</p>}
      </div>
    </>
  );
}
