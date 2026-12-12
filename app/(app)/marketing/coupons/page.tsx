import { DataTable } from "@/components/ui/DataTable";
import { KpiCard } from "@/components/ui/KpiCard";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { dashboardContext } from "@/lib/dashboard/context";
import { formatInr, formatInteger, formatPercent } from "@/lib/format";
import { couponSummary, couponTable } from "@/lib/metrics/coupons";
import { windowOf } from "@/lib/metrics/period";

const dash = "—";

export default async function CouponsPage(props: PageProps<"/marketing/coupons">) {
  const ctx = await dashboardContext("/marketing/coupons", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, scope, timeZone } = ctx;
  const w = windowOf(scope.range, timeZone);
  const [s, rows] = await Promise.all([couponSummary(user.businessId, w), couponTable(user.businessId, w)]);
  const header = <DashboardHeader ctx={ctx} path="/marketing/coupons" importSources={[]} exportIds={[]} hasData={false} />;
  if (s.orders === 0) {
    return (
      <>
        {header}
        <Notice tone="info" title="No orders in this period">Pick a period with orders, or import Shopify orders.</Notice>
      </>
    );
  }
  const share = s.orders ? s.withCode / s.orders : null;
  return (
    <>
      {header}
      <div className="flex flex-col gap-8">
        <section aria-label="Coupon totals" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard label="Orders with a code" unit="percent" polarity="neutral" status="actual" value={share} noComparison />
          <KpiCard label="Discount given on them" unit="inr" polarity="lower_is_better" status="actual" value={s.discount} noComparison />
          <KpiCard label="Average order, with a code" unit="inr" polarity="neutral" status="actual" value={s.aovWith} reason="No coded orders" noComparison />
          <KpiCard label="Average order, no code" unit="inr" polarity="neutral" status="actual" value={s.aovWithout} reason="No uncoded orders" noComparison />
        </section>
        <section aria-labelledby="code-title">
          <h2 id="code-title" className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">Codes by orders</h2>
          <p className="mb-3 text-xs text-muted">An order with two codes counts under both, and its discount is split evenly between them. Automatic discounts (no code) are not listed.</p>
          <DataTable
            caption="Discount codes with their orders, revenue and discount given"
            rows={rows}
            rowKey={(r) => r.code}
            empty="No order in this period used a discount code."
            columns={[
              { key: "c", header: "Code", render: (r) => <span className="font-medium">{r.code}</span> },
              { key: "o", header: "Orders", align: "right", render: (r) => formatInteger(r.orders) },
              { key: "rev", header: "Revenue", align: "right", render: (r) => formatInr(r.revenue) },
              { key: "d", header: "Discount given", align: "right", render: (r) => formatInr(r.discount) },
              { key: "ds", header: "Of item value", align: "right", hideOnNarrow: true, render: (r) => (r.discountShare === null ? dash : formatPercent(r.discountShare)) },
              { key: "aov", header: "Average order", align: "right", hideOnNarrow: true, render: (r) => (r.aov === null ? dash : formatInr(r.aov)) },
            ]}
          />
        </section>
      </div>
    </>
  );
}
