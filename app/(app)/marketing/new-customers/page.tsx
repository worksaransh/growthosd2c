import { DataTable } from "@/components/ui/DataTable";
import { KpiCard } from "@/components/ui/KpiCard";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { dashboardContext } from "@/lib/dashboard/context";
import { formatInr, formatInteger, formatPercent } from "@/lib/format";
import { adsByChannel } from "@/lib/metrics/marketing";
import { newByChannel, newCustomerTotals } from "@/lib/metrics/new-customers";

const dash = "—";
const div = (a: number, b: number): number | null => (b > 0 ? a / b : null);

export default async function NewCustomersPage(props: PageProps<"/marketing/new-customers">) {
  const ctx = await dashboardContext("/marketing/new-customers", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, scope, current } = ctx;
  const header = <DashboardHeader ctx={ctx} path="/marketing/new-customers" importSources={[]} exportIds={[]} hasData={false} />;
  const [t, byChannel, ads] = await Promise.all([newCustomerTotals(user.businessId, current), newByChannel(user.businessId, current), adsByChannel(user.businessId, scope.range)]);
  if (t.orders === 0) return <>{header}<Notice tone="info" title="No orders in this period">Pick a period with orders.</Notice></>;
  const spend = ads.meta.spend + ads.google.spend;
  const adCh = [{ label: "Meta ads", spend: ads.meta.spend }, { label: "Google ads", spend: ads.google.spend }];
  return (
    <>
      {header}
      <div className="flex flex-col gap-8">
        <Notice tone="info" title="How to read this">
          &ldquo;New&rdquo; means the buyer has no earlier order in the imported history, so it is only as good as how far back your orders go. nCAC = all ad spend ÷ new customers. nROAS = revenue from new customers ÷ all ad spend. Orders with no email or phone ({formatInteger(t.anonymousOrders)}) can&apos;t be classed and are left out of both groups.
        </Notice>
        <section aria-label="New customer economics" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard label="New customers" unit="integer" polarity="higher_is_better" status="calculated" value={t.newCustomers} noComparison />
          <KpiCard label="nCAC" unit="inr" polarity="lower_is_better" status="calculated" value={div(spend, t.newCustomers)} reason="Needs ad spend and new customers" noComparison />
          <KpiCard label="nROAS" unit="ratio" polarity="higher_is_better" status="calculated" value={div(t.newRevenue, spend)} reason="Needs ad spend" noComparison />
          <KpiCard label="Revenue from new customers" unit="inr" polarity="higher_is_better" status="calculated" value={t.newRevenue} noComparison />
          <KpiCard label="Repeat customer rate" unit="percent" polarity="higher_is_better" status="calculated" value={div(t.repeatCustomers, t.customers)} reason="No known buyers" noComparison />
          <KpiCard label="Orders from returning buyers" unit="percent" polarity="higher_is_better" status="calculated" value={div(t.returningOrders, t.newOrders + t.returningOrders)} reason="No known buyers" noComparison />
          <KpiCard label="Revenue from returning buyers" unit="inr" polarity="higher_is_better" status="calculated" value={t.returningRevenue} noComparison />
          <KpiCard label="Blended ROAS (all revenue)" unit="ratio" polarity="higher_is_better" status="calculated" value={div(t.revenue, spend)} reason="Needs ad spend" noComparison />
        </section>
        <section aria-labelledby="ch-title">
          <h2 id="ch-title" className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">New customers by the channel of their last visit</h2>
          <p className="mb-3 text-xs text-muted">Last-visit channel is Shopify&apos;s record. &ldquo;Not attributed&rdquo; are orders it has no visit for (often GoKwik checkouts): they are shown, never dropped.</p>
          <DataTable
            caption="Orders and new customers by channel"
            rows={byChannel}
            rowKey={(r) => r.channel}
            columns={[
              { key: "c", header: "Channel", render: (r) => <span className="font-medium">{r.channel}</span> },
              { key: "o", header: "Orders", align: "right", render: (r) => formatInteger(r.orders) },
              { key: "n", header: "New customers", align: "right", render: (r) => formatInteger(r.newCustomers) },
              { key: "s", header: "New share", align: "right", render: (r) => (r.newShare === null ? dash : formatPercent(r.newShare)) },
              { key: "nr", header: "New-customer revenue", align: "right", hideOnNarrow: true, render: (r) => formatInr(r.newRevenue) },
              { key: "of", header: "Of all orders", align: "right", hideOnNarrow: true, render: (r) => formatPercent(r.orders / t.orders) },
            ]}
          />
        </section>
        <section aria-labelledby="plat-title">
          <h2 id="plat-title" className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">Each ad platform against the customers its last visits won</h2>
          <p className="mb-3 text-xs text-muted">A platform&apos;s own spend ÷ new customers whose last visit was that platform. It overstates the cost where a buyer was shown ads on both, or first met the brand somewhere else.</p>
          <DataTable
            caption="Platform spend against new customers won"
            rows={adCh}
            rowKey={(r) => r.label}
            columns={[
              { key: "p", header: "Platform", render: (r) => <span className="font-medium">{r.label}</span> },
              { key: "sp", header: "Spend", align: "right", render: (r) => formatInr(r.spend) },
              { key: "n", header: "New customers", align: "right", render: (r) => formatInteger(byChannel.find((c) => c.channel === r.label)?.newCustomers ?? 0) },
              { key: "ncac", header: "nCAC", align: "right", render: (r) => { const n = byChannel.find((c) => c.channel === r.label)?.newCustomers ?? 0; return n ? formatInr(r.spend / n) : dash; } },
              { key: "nroas", header: "nROAS", align: "right", render: (r) => { const v = byChannel.find((c) => c.channel === r.label)?.newRevenue ?? 0; return r.spend ? `${(v / r.spend).toFixed(2)}x` : dash; } },
            ]}
          />
        </section>
      </div>
    </>
  );
}
