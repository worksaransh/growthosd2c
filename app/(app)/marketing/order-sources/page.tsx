import Link from "next/link";
import { DataTable } from "@/components/ui/DataTable";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { dashboardContext } from "@/lib/dashboard/context";
import { formatInr, formatInteger, formatPercent } from "@/lib/format";
import { ratio } from "@/lib/metrics/formulas";
import { adsByChannel } from "@/lib/metrics/marketing";
import { hasOrderSources, ordersBySource, sourceCoverage, type SourceRow } from "@/lib/metrics/order-sources";
import { windowOf } from "@/lib/metrics/period";

const dash = "—";

function table(caption: string, rows: SourceRow[]) {
  const total = rows.reduce((sum, r) => sum + r.value, 0);
  return (
    <DataTable
      caption={caption}
      rows={rows}
      rowKey={(r) => r.channel}
      columns={[
        { key: "channel", header: "Channel", render: (r) => <span className="font-medium">{r.channel}</span> },
        { key: "orders", header: "Orders", align: "right", render: (r) => formatInteger(r.orders) },
        { key: "value", header: "Order value", align: "right", render: (r) => formatInr(r.value) },
        { key: "share", header: "Share", align: "right", hideOnNarrow: true, render: (r) => { const s = ratio(r.value, total); return s === null ? dash : formatPercent(s); } },
      ]}
    />
  );
}

export default async function OrderSourcesPage(props: PageProps<"/marketing/order-sources">) {
  const ctx = await dashboardContext("/marketing/order-sources", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, scope, timeZone } = ctx;
  const header = <DashboardHeader ctx={ctx} path="/marketing/order-sources" importSources={[]} exportIds={[]} hasData={false} />;

  if (!(await hasOrderSources(user.businessId))) {
    return (
      <>
        {header}
        <Notice tone="info" title="No order sources yet">
          The Shopify connection reads how each recent order&apos;s buyer arrived. Connect Shopify in <Link className="underline" href="/settings/connections">Settings, Connections</Link> and it appears after the next read. Shopify
          only gives this for orders from the last 60 days unless the app has the read_all_orders permission, and an order from a file import has none.
        </Notice>
      </>
    );
  }

  const w = windowOf(scope.range, timeZone);
  const [first, last, coverage, ads] = await Promise.all([ordersBySource(user.businessId, w, "first"), ordersBySource(user.businessId, w, "last"), sourceCoverage(user.businessId, w), adsByChannel(user.businessId, scope.range)]);
  const lastValue = (channel: string) => last.find((r) => r.channel === channel)?.value ?? 0;
  const claims = [
    { key: "meta", label: "Meta Ads", claimed: ads.meta.conversionValue, shopify: lastValue("Meta ads") },
    { key: "google", label: "Google Ads", claimed: ads.google.conversionValue, shopify: lastValue("Google ads") },
  ];

  return (
    <>
      {header}
      <div className="flex flex-col gap-8">
        <Notice tone="warning" title="Where each order's source comes from">
          For orders placed through GoKwik&apos;s checkout, the source is the campaign link&apos;s utm tags that GoKwik recorded when the buyer arrived. GoKwik keeps only that one link, so it is shown as the <strong>last visit</strong>, and the first-visit table
          stays mostly &quot;Not attributed&quot;. Orders Shopify itself tracked (its own online-store checkout) also have a first visit. Ads without utm_source and utm_medium tags show up as direct or organic, and a tag that holds a campaign name is read as Meta ads.
          Order value is what the buyer paid less refunds; cancelled orders are left out.
        </Notice>
        {coverage.orders > coverage.attributed && (
          <Notice tone="info" title={`Sources are known for ${formatInteger(coverage.attributed)} of ${formatInteger(coverage.orders)} orders in this period`}>
            The rest are shown as &quot;Not attributed&quot;: orders older than Shopify&apos;s 60-day limit, from a file import, placed in a shop or by hand, or still being attributed (it can take a few hours).
          </Notice>
        )}

        <section aria-labelledby="first-title">
          <h2 id="first-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">First visit: what brought the buyer in</h2>
          {table("Orders and value by the channel of the buyer's first visit", first)}
        </section>
        <section aria-labelledby="last-title">
          <h2 id="last-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">Last visit: what the buyer came from just before buying</h2>
          {table("Orders and value by the channel of the buyer's last visit", last)}
        </section>

        <section aria-labelledby="claims-title">
          <h2 id="claims-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">What the ad platforms claim next to what Shopify recorded</h2>
          <DataTable
            caption="Purchase value each ad platform reports against order value Shopify credits to that platform's ads by last visit"
            rows={claims}
            rowKey={(r) => r.key}
            columns={[
              { key: "label", header: "Platform", render: (r) => <span className="font-medium">{r.label}</span> },
              { key: "claimed", header: "Platform's claim", align: "right", render: (r) => (r.claimed === null ? dash : formatInr(r.claimed)) },
              { key: "shopify", header: "Shopify, last visit", align: "right", render: (r) => formatInr(r.shopify) },
              { key: "gap", header: "Claim over Shopify", align: "right", render: (r) => (r.claimed === null ? dash : formatInr(r.claimed - r.shopify)) },
            ]}
          />
          <p className="mt-2 text-xs text-muted">A platform&apos;s claim uses its own attribution window and counts views as well as clicks, so it is normally larger. Shopify&apos;s figure only counts orders whose last visit came from that platform&apos;s tagged ads.</p>
        </section>
      </div>
    </>
  );
}
