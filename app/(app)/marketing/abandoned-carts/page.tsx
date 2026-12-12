import Link from "next/link";
import { LineChart } from "@/components/charts/LineChart";
import { DataTable } from "@/components/ui/DataTable";
import { KpiCard } from "@/components/ui/KpiCard";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { dashboardContext } from "@/lib/dashboard/context";
import { formatInr, formatInteger, formatPercent } from "@/lib/format";
import { ratio } from "@/lib/metrics/formulas";
import { eachDay } from "@/lib/metrics/period";
import { abandonedBy, abandonedPerDay, abandonedSummary, completionByChannel, hasAbandonedCarts, type Slice } from "@/lib/metrics/abandoned";
import { windowOf } from "@/lib/metrics/period";

const dash = "—";

function slices(caption: string, first: string, rows: Slice[], total: number) {
  return (
    <DataTable
      caption={caption}
      rows={rows}
      rowKey={(r) => r.key}
      columns={[
        { key: "k", header: first, render: (r) => <span className="font-medium">{r.key}</span> },
        { key: "carts", header: "Carts", align: "right", render: (r) => formatInteger(r.carts) },
        { key: "value", header: "Value", align: "right", render: (r) => formatInr(r.value) },
        { key: "share", header: "Share of carts", align: "right", hideOnNarrow: true, render: (r) => { const s = ratio(r.carts, total); return s === null ? dash : formatPercent(s); } },
      ]}
    />
  );
}

export default async function AbandonedCartsPage(props: PageProps<"/marketing/abandoned-carts">) {
  const ctx = await dashboardContext("/marketing/abandoned-carts", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, scope, timeZone } = ctx;
  const header = <DashboardHeader ctx={ctx} path="/marketing/abandoned-carts" importSources={[]} exportIds={[]} hasData={false} />;

  if (!(await hasAbandonedCarts(user.businessId))) {
    return (
      <>
        {header}
        <Notice tone="info" title="No abandoned carts yet">
          Download GoKwik&apos;s Abandoned Cart report (Admin, Reports) and read it in with <code>npm run import-gokwik-carts</code>. Each brand has its own report, and nothing about the buyer (name, phone, email, address) is kept.
        </Notice>
      </>
    );
  }

  const w = windowOf(scope.range, timeZone);
  const [summary, stages, channels, products, completion, perDay] = await Promise.all([
    abandonedSummary(user.businessId, w),
    abandonedBy(user.businessId, w, "stage"),
    abandonedBy(user.businessId, w, "channel"),
    abandonedBy(user.businessId, w, "product", 10),
    completionByChannel(user.businessId, w),
    abandonedPerDay(user.businessId, w, timeZone),
  ]);
  if (summary.carts === 0) {
    return (
      <>
        {header}
        <Notice tone="info" title="No abandoned carts in this period">GoKwik&apos;s report has none for these dates. Pick a period it covers, or read a newer report. See <Link className="underline" href="/settings/connections">Connections</Link>.</Notice>
      </>
    );
  }
  const atPayment = stages.filter((s) => /payment/i.test(s.key)).reduce((a, s) => a + s.carts, 0);

  return (
    <>
      {header}
      <div className="flex flex-col gap-8">
        <Notice tone="warning" title="Carts, not people">
          These are checkouts a buyer started and did not finish, from GoKwik&apos;s own report. One buyer can abandon more than one cart, a buyer who left may well have bought later, and a cart that ended in an order is
          not in this report. Value is the cart total at the time. The report is a snapshot of when it was downloaded.
        </Notice>

        <section aria-label="Abandoned cart totals" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard label="Abandoned carts" unit="integer" polarity="lower_is_better" status="actual" value={summary.carts} noComparison />
          <KpiCard label="Value left in carts" unit="inr" polarity="lower_is_better" status="actual" value={summary.value} noComparison />
          <KpiCard label="Average cart" unit="inr" polarity="neutral" status="actual" value={summary.avgValue} noComparison />
          <KpiCard label="Left at the payment step" unit="percent" polarity="lower_is_better" status="actual" value={summary.carts ? atPayment / summary.carts : null} reason="No carts" noComparison />
        </section>

        <section aria-labelledby="trend-title" className="rounded-lg border border-line bg-surface p-4">
          <h2 id="trend-title" className="mb-3 text-sm font-semibold">Carts abandoned each day</h2>
          <LineChart label="Abandoned carts by day" points={eachDay(scope.range).map((x) => ({ x, y: perDay.get(x) ?? 0 }))} format={(v) => formatInteger(v)} />
        </section>

        <section aria-labelledby="stage-title">
          <h2 id="stage-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">Where buyers left</h2>
          {slices("Abandoned carts by the checkout step they left at", "Step", stages, summary.carts)}
        </section>

        <section aria-labelledby="completion-title">
          <h2 id="completion-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">Checkouts that finished, by channel</h2>
          <DataTable
            caption="Orders placed and carts abandoned by the channel the buyer came through, and the share that finished"
            rows={completion}
            rowKey={(r) => r.channel}
            columns={[
              { key: "channel", header: "Channel", render: (r) => <span className="font-medium">{r.channel}</span> },
              { key: "orders", header: "Orders", align: "right", render: (r) => formatInteger(r.orders) },
              { key: "carts", header: "Abandoned", align: "right", render: (r) => formatInteger(r.carts) },
              { key: "done", header: "Finished", align: "right", render: (r) => (r.completion === null ? dash : formatPercent(r.completion)) },
            ]}
          />
          <p className="mt-2 text-xs text-muted">Orders are counted by the same last-visit channel as the Order sources screen. A channel with few carts and orders says little: read the larger ones.</p>
        </section>

        <section aria-labelledby="channel-title">
          <h2 id="channel-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">Abandoned carts by channel</h2>
          {slices("Abandoned carts by channel", "Channel", channels, summary.carts)}
        </section>

        <section aria-labelledby="product-title">
          <h2 id="product-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">Products left behind most</h2>
          {slices("Abandoned carts by product", "Product", products, summary.carts)}
        </section>
      </div>
    </>
  );
}
