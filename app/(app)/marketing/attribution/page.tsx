import { DataStatusBadge } from "@/components/ui/DataStatusBadge";
import { DataTable } from "@/components/ui/DataTable";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { PeriodNotice } from "@/features/dashboard/PeriodNotice";
import { ModuleEmptyState } from "@/features/modules/ModuleEmptyState";
import { importableSources } from "@/lib/access/permissions";
import { getCoverage } from "@/lib/coverage";
import { dashboardContext } from "@/lib/dashboard/context";
import { loadBlended } from "@/lib/dashboard/marketing-data";
import type { DataStatus } from "@/lib/data-status";
import { formatInr, formatPercent } from "@/lib/format";
import { ratio } from "@/lib/metrics/formulas";
import { bothCover } from "@/lib/metrics/marketing-kpis";
import { CHANNEL_LABEL } from "@/lib/metrics/marketing";
import { findModule } from "@/lib/nav";

const dash = "—";

type Row = { key: string; source: string; value: number | null; note: string; status: DataStatus; strong?: boolean };

export default async function AttributionPage(props: PageProps<"/marketing/attribution">) {
  const ctx = await dashboardContext("/marketing/attribution", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, granted, scope } = ctx;
  const appModule = findModule("/marketing/attribution")!;

  const data = await loadBlended(ctx);
  const header = <DashboardHeader ctx={ctx} path="/marketing/attribution" importSources={["meta_ads", "google_ads", "shopify"]} exportIds={[]} hasData={false} />;
  // This screen compares ad claims with Shopify revenue, so it needs both.
  if (data.adCoverage === null || data.orderCoverage === null || !data.sales) {
    return (
      <>
        {header}
        <ModuleEmptyState module={appModule} coverage={await getCoverage(user.businessId)} uploadSources={importableSources(granted)} />
      </>
    );
  }

  const covered = bothCover(data.adsCovered, data.ordersCovered);
  const exact: DataStatus = covered === "complete" ? "calculated" : "partial";
  const shopify = data.sales.current.netRevenue;
  const claimed = (channel: "meta" | "google") => data.byChannel[channel].conversionValue;
  const meta = claimed("meta");
  const google = claimed("google");
  const claims = meta === null && google === null ? null : (meta ?? 0) + (google ?? 0);
  const beyond = claims === null ? null : Math.max(0, claims - shopify);

  const rows: Row[] = [
    { key: "shopify", source: "Shopify net revenue", value: shopify, note: "What your orders actually came to. The record everything else is held against.", status: exact, strong: true },
    { key: "meta", source: `${CHANNEL_LABEL.meta}: purchase value it reports`, value: meta, note: meta === null ? "Not in the imported files." : "Meta's claim, in its own attribution window.", status: "actual" },
    { key: "google", source: `${CHANNEL_LABEL.google}: purchase value it reports`, value: google, note: google === null ? "Not in the imported files." : "Google's claim, in its own attribution window.", status: "actual" },
    { key: "claims", source: "Both platforms' claims, added", value: claims, note: "Not revenue: an order both platforms claim is counted twice here.", status: exact },
    { key: "beyond", source: "Claimed beyond Shopify's revenue", value: beyond, note: "Revenue the platforms claim that Shopify has no order for. Overlap and generous attribution windows show up here.", status: exact },
  ];

  return (
    <>
      {header}
      <div className="flex flex-col gap-8">
        <PeriodNotice range={scope.range} coverage={data.adCoverage} what="ad figures" />
        <PeriodNotice range={scope.range} coverage={data.orderCoverage} what="orders" />

        <Notice tone="warning" title="The platforms' figures are claims, and they overlap">
          Meta and Google each report the purchases their ads led to, using their own rules, and a shopper who clicked both can be claimed by both. Shopify&apos;s export doesn&apos;t say which ad an order
          came from, so the overlap can&apos;t be measured order by order; it shows up here as claims that add up to more than Shopify recorded. For one number that needs no attribution, use MER on Channel
          Performance.
        </Notice>

        <section aria-labelledby="claims-title">
          <h2 id="claims-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
            Claimed revenue next to actual revenue
          </h2>
          <DataTable
            caption="Revenue claimed by each platform against Shopify's net revenue"
            rows={rows}
            rowKey={(row) => row.key}
            columns={[
              { key: "source", header: "Source", render: (row) => <span className={row.strong ? "font-semibold" : ""}>{row.source}</span> },
              { key: "value", header: "Revenue", align: "right", render: (row) => (row.value === null ? dash : <span className={row.strong ? "font-semibold" : ""}>{formatInr(row.value)}</span>) },
              {
                key: "share",
                header: "Of Shopify's",
                align: "right",
                hideOnNarrow: true,
                render: (row) => {
                  const share = row.value === null ? null : ratio(row.value, shopify);
                  return share === null ? dash : formatPercent(share);
                },
              },
              { key: "note", header: "How to read it", hideOnNarrow: true, render: (row) => <span className="text-ink-2">{row.note}</span> },
              { key: "status", header: "Status", render: (row) => <DataStatusBadge status={row.value === null ? "missing" : row.status} /> },
            ]}
          />
        </section>
      </div>
    </>
  );
}
