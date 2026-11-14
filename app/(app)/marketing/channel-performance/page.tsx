import Link from "next/link";
import { LineChart } from "@/components/charts/LineChart";
import { coveredCompare, coveredPoints } from "@/components/charts/points";
import { DataTable } from "@/components/ui/DataTable";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { KpiGrid } from "@/features/dashboard/KpiGrid";
import { PeriodNotice } from "@/features/dashboard/PeriodNotice";
import { ModuleEmptyState } from "@/features/modules/ModuleEmptyState";
import { importableSources } from "@/lib/access/permissions";
import { getCoverage } from "@/lib/coverage";
import { dashboardContext } from "@/lib/dashboard/context";
import { loadBlended } from "@/lib/dashboard/marketing-data";
import { comparedWith } from "@/lib/date-range";
import { hrefWithFilters } from "@/lib/filter-links";
import { formatInr, formatPercent, formatRatio } from "@/lib/format";
import { MARKETING_DEFINITIONS } from "@/lib/metrics/definitions";
import { roas } from "@/lib/metrics/formulas";
import { AD_CHANNELS, CHANNEL_LABEL, adsByDay } from "@/lib/metrics/marketing";
import { findModule } from "@/lib/nav";

const PATH = { meta: "/marketing/meta-ads", google: "/marketing/google-ads" } as const;
const dash = "—";

export default async function ChannelPerformancePage(props: PageProps<"/marketing/channel-performance">) {
  const ctx = await dashboardContext("/marketing/channel-performance", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, granted, scope, filters, query } = ctx;
  const appModule = findModule("/marketing/channel-performance")!;

  const data = await loadBlended(ctx);
  const header = (
    <DashboardHeader ctx={ctx} path="/marketing/channel-performance" importSources={["meta_ads", "google_ads", "shopify"]} exportIds={["ad-spend-daily"]} hasData={data.adCoverage !== null} />
  );
  if (data.adCoverage === null) {
    return (
      <>
        {header}
        <ModuleEmptyState module={appModule} coverage={await getCoverage(user.businessId)} uploadSources={importableSources(granted)} />
      </>
    );
  }

  const hasSpend = data.adsCovered !== "none";
  const [daily, previousDaily] = hasSpend ? await Promise.all([adsByDay(user.businessId, scope.range), adsByDay(user.businessId, scope.compare)]) : [[], []];
  const points = coveredPoints(daily, data.adCoverage, (day) => day.spend);
  const compare = coveredCompare(previousDaily, points, data.adCoverage, (day) => day.spend);
  const total = data.ads.current;
  const carried = new URLSearchParams(query);

  return (
    <>
      {header}
      <div className="flex flex-col gap-8">
        <PeriodNotice range={scope.range} coverage={data.adCoverage} what="ad figures" />
        {data.sales && <PeriodNotice range={scope.range} coverage={data.orderCoverage} what="orders" />}
        {!data.sales && (
          <Notice tone="info" title="MER, CAC and cost per purchase need Shopify orders">
            They divide Shopify&apos;s revenue, orders and new customers by your ad spend, so they stay empty until orders are imported.
          </Notice>
        )}

        <KpiGrid
          compareLabel={comparedWith(filters.compare.preset, scope.compare)}
          items={[data.tiles.ad_spend, data.tiles.net_revenue, data.tiles.mer, data.tiles.cost_per_purchase, data.tiles.cac, data.tiles.new_customers, data.tiles.roas]}
        />

        {hasSpend && (
          <>
            <section aria-labelledby="channels-title">
              <h2 id="channels-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
                By channel
              </h2>
              <DataTable
                caption="Spend and platform-reported results by channel"
                rows={AD_CHANNELS.map((channel) => ({ channel, summary: data.byChannel[channel] }))}
                rowKey={(row) => row.channel}
                footer={
                  <tr>
                    <td className="px-3 py-2">Total</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatInr(total.spend)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{total.spend > 0 ? "100%" : dash}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{total.conversionValue === null ? dash : formatInr(total.conversionValue)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{total.conversionValue === null ? dash : (roas(total.conversionValue, total.spendWithValue) === null ? dash : formatRatio(roas(total.conversionValue, total.spendWithValue)!))}</td>
                  </tr>
                }
                columns={[
                  {
                    key: "channel",
                    header: "Channel",
                    render: (row) => (
                      <Link href={hrefWithFilters(PATH[row.channel], carried)} className="font-medium underline-offset-2 hover:underline">
                        {CHANNEL_LABEL[row.channel]}
                      </Link>
                    ),
                  },
                  { key: "spend", header: "Spend", align: "right", render: (row) => formatInr(row.summary.spend) },
                  { key: "share", header: "Share of spend", align: "right", hideOnNarrow: true, render: (row) => (total.spend === 0 ? dash : formatPercent(row.summary.spend / total.spend)) },
                  { key: "value", header: "Purchase value*", align: "right", hideOnNarrow: true, render: (row) => (row.summary.conversionValue === null ? dash : formatInr(row.summary.conversionValue)) },
                  {
                    key: "roas",
                    header: "ROAS*",
                    align: "right",
                    render: (row) => {
                      const value = row.summary.conversionValue === null ? null : roas(row.summary.conversionValue, row.summary.spendWithValue);
                      return value === null ? dash : formatRatio(value);
                    },
                  },
                ]}
              />
              <p className="mt-2 text-xs text-muted">* As each platform reports it, in its own attribution. They overlap, so they are not added up as if they were Shopify revenue.</p>
            </section>

            <section aria-labelledby="trend-title">
              <h2 id="trend-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
                Ad spend by day, both channels
              </h2>
              <div className="rounded-lg border border-line bg-surface p-4">
                <LineChart label="Ad spend by day, both channels" points={points} compare={compare} format={(value) => formatInr(value)} />
              </div>
            </section>
          </>
        )}

        <details className="rounded-lg border border-line bg-surface px-4 py-3 text-sm">
          <summary className="cursor-pointer font-medium">How this is calculated</summary>
          <dl className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-[14rem_1fr]">
            {MARKETING_DEFINITIONS.map(([term, definition]) => (
              <div key={term} className="contents">
                <dt className="font-medium">{term}</dt>
                <dd className="text-ink-2">{definition}</dd>
              </div>
            ))}
          </dl>
        </details>
      </div>
    </>
  );
}
