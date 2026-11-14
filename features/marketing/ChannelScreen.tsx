import Link from "next/link";
import { LineChart } from "@/components/charts/LineChart";
import { coveredCompare, coveredPoints } from "@/components/charts/points";
import { DataTable } from "@/components/ui/DataTable";
import { Notice } from "@/components/ui/Notice";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { KpiGrid } from "@/features/dashboard/KpiGrid";
import { PeriodNotice } from "@/features/dashboard/PeriodNotice";
import { ModuleEmptyState } from "@/features/modules/ModuleEmptyState";
import { importableSources } from "@/lib/access/permissions";
import { getCoverage } from "@/lib/coverage";
import type { DashboardContext } from "@/lib/dashboard/context";
import { loadChannel } from "@/lib/dashboard/marketing-data";
import { comparedWith } from "@/lib/date-range";
import { hrefWithFilters } from "@/lib/filter-links";
import { formatInr, formatInteger, formatPercent, formatRatio } from "@/lib/format";
import { MARKETING_DEFINITIONS } from "@/lib/metrics/definitions";
import { costPerConversion, cpc, ctr, roas } from "@/lib/metrics/formulas";
import { CHANNEL_LABEL, adsByCampaign, adsByDay, type AdChannelKey } from "@/lib/metrics/marketing";
import { findModule } from "@/lib/nav";

const SOURCE = { meta: "meta_ads", google: "google_ads" } as const;
const EXPORT = { meta: "meta-campaigns", google: "google-campaigns" } as const;

/** Purchases are whole at Meta and fractions at Google (data-driven attribution): show a fraction only when there is one. */
const formatConversions = (value: number) => (Number.isInteger(value) ? formatInteger(value) : value.toFixed(2));
const dash = "—";

type Props = { ctx: DashboardContext; channel: AdChannelKey; path: string };

/** One ad platform's screen: its own tiles, daily spend, and a table of its campaigns. Used by Meta Ads and Google Ads. */
export async function ChannelScreen({ ctx, channel, path }: Props) {
  const { user, granted, scope, filters, query } = ctx;
  const appModule = findModule(path)!;
  const label = CHANNEL_LABEL[channel];

  const data = await loadChannel(ctx, channel);
  const header = <DashboardHeader ctx={ctx} path={path} importSources={[SOURCE[channel]]} exportIds={[EXPORT[channel], "ad-spend-daily"]} hasData={data.coverage !== null} />;
  if (data.coverage === null) {
    return (
      <>
        {header}
        <ModuleEmptyState module={appModule} coverage={await getCoverage(user.businessId)} uploadSources={importableSources(granted)} />
      </>
    );
  }

  const hasFigures = data.covered !== "none";
  const [daily, previousDaily, campaigns] = hasFigures
    ? await Promise.all([
        adsByDay(user.businessId, scope.range, [channel]),
        adsByDay(user.businessId, scope.compare, [channel]),
        adsByCampaign(user.businessId, scope.range, [channel]),
      ])
    : [[], [], []];

  const { current: c, tiles } = data;
  const claims = c.conversions !== null || c.conversionValue !== null;
  const points = coveredPoints(daily, data.coverage, (day) => day.spend);
  const compare = coveredCompare(previousDaily, points, data.coverage, (day) => day.spend);

  return (
    <>
      {header}
      <div className="flex flex-col gap-8">
        <PeriodNotice range={scope.range} coverage={data.coverage} what="ad figures" />

        <KpiGrid
          compareLabel={comparedWith(filters.compare.preset, scope.compare)}
          items={[tiles.spend, tiles.impressions, tiles.clicks, tiles.ctr, tiles.cpc, tiles.cpm, tiles.conversions, tiles.conversion_value, tiles.roas, tiles.cost_per_conversion]}
        />

        {hasFigures && claims && (
          <Notice tone="info" title={`Purchases and ROAS are what ${label} says`}>
            They use {label}&apos;s own attribution, not Shopify&apos;s record of orders, and Meta and Google can both claim the same order.{" "}
            <Link href={hrefWithFilters("/marketing/attribution", new URLSearchParams(query))} className="underline underline-offset-2">
              See them next to Shopify revenue
            </Link>
            .
          </Notice>
        )}

        {hasFigures && (
          <>
            <section aria-labelledby="spend-title">
              <h2 id="spend-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
                Ad spend by day
              </h2>
              <div className="rounded-lg border border-line bg-surface p-4">
                <LineChart label={`${label} spend by day`} points={points} compare={compare} format={(value) => formatInr(value)} />
              </div>
            </section>

            <section aria-labelledby="campaigns-title">
              <h2 id="campaigns-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
                Campaigns ({formatInteger(campaigns.length)})
              </h2>
              <DataTable
                caption={`${label} campaigns, biggest spend first`}
                rows={campaigns}
                rowKey={(row) => row.id}
                footer={
                  <tr>
                    <td className="px-3 py-2">Total</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatInr(c.spend)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{c.spend > 0 ? "100%" : dash}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatInteger(c.clicks)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{show(ctr(c.clicks, c.impressions), formatPercent)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{show(cpc(c.spend, c.clicks), formatInr)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{c.conversions === null ? dash : formatConversions(c.conversions)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{c.conversionValue === null ? dash : formatInr(c.conversionValue)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{c.conversionValue === null ? dash : show(roas(c.conversionValue, c.spendWithValue), formatRatio)}</td>
                  </tr>
                }
                columns={[
                  { key: "name", header: "Campaign", render: (row) => <span className="font-medium">{row.name}</span> },
                  { key: "spend", header: "Spend", align: "right", render: (row) => formatInr(row.spend) },
                  { key: "share", header: "Share", align: "right", hideOnNarrow: true, render: (row) => show(c.spend === 0 ? null : row.spend / c.spend, formatPercent) },
                  { key: "clicks", header: "Clicks", align: "right", hideOnNarrow: true, render: (row) => formatInteger(row.clicks) },
                  { key: "ctr", header: "CTR", align: "right", hideOnNarrow: true, render: (row) => show(ctr(row.clicks, row.impressions), formatPercent) },
                  { key: "cpc", header: "CPC", align: "right", hideOnNarrow: true, render: (row) => show(cpc(row.spend, row.clicks), formatInr) },
                  { key: "conversions", header: "Purchases*", align: "right", hideOnNarrow: true, render: (row) => (row.conversions === null ? dash : formatConversions(row.conversions)) },
                  { key: "value", header: "Value*", align: "right", hideOnNarrow: true, render: (row) => (row.conversionValue === null ? dash : formatInr(row.conversionValue)) },
                  {
                    key: "roas",
                    header: "ROAS*",
                    align: "right",
                    render: (row) => (row.conversionValue === null ? dash : show(roas(row.conversionValue, row.spendWithValue), formatRatio)),
                  },
                ]}
              />
              <p className="mt-2 text-xs text-muted">
                * As {label} reports them (not Shopify&apos;s figures). Cost per purchase by {label}:{" "}
                {c.conversions === null ? "not reported" : show(costPerConversion(c.spendWithConversions, c.conversions), formatInr)}.
              </p>
            </section>
          </>
        )}

        <details className="rounded-lg border border-line bg-surface px-4 py-3 text-sm">
          <summary className="cursor-pointer font-medium">How this is calculated</summary>
          <dl className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-[14rem_1fr]">
            {MARKETING_DEFINITIONS.slice(0, 6).map(([term, definition]) => (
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

/** A figure, or a dash when there is none (nothing to divide by). */
function show(value: number | null, format: (value: number) => string): string {
  return value === null ? dash : format(value);
}
