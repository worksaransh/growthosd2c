import { Fragment } from "react";
import Link from "next/link";
import { LineChart } from "@/components/charts/LineChart";
import { coveredCompare, coveredPoints } from "@/components/charts/points";
import { redirect } from "next/navigation";
import { ScopeSummary } from "@/components/shell/ScopeSummary";
import { KpiCard } from "@/components/ui/KpiCard";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageActions } from "@/features/dashboard/PageActions";
import { PeriodNotice } from "@/features/dashboard/PeriodNotice";
import { StatusStrip } from "@/features/overview/StatusStrip";
import { AttentionCard } from "@/features/overview/AttentionCard";
import { DataHealth, type HealthSource } from "@/features/overview/DataHealth";
import { SetupChecklist } from "@/features/overview/SetupChecklist";
import { can, permissionSet } from "@/lib/access/current-user";
import { canOpen } from "@/lib/access/routes";
import { openAlertCount } from "@/lib/alerts/service";
import { codToConfirmCount } from "@/lib/leads/cod-confirm";
import { freshness } from "@/lib/dashboard/freshness";
import { attentionToday } from "@/lib/metrics/attention";
import { windowOf } from "@/lib/metrics/period";
import { salesByDay } from "@/lib/metrics/sales";
import { formatInr } from "@/lib/format";
import { adCoverage } from "@/lib/metrics/marketing";
import { shipmentCoverage } from "@/lib/metrics/operations";
import { paymentCoverage } from "@/lib/metrics/payments";
import { orderCoverage } from "@/lib/metrics/sales";
import { getCoverage } from "@/lib/coverage";
import { dashboardContext } from "@/lib/dashboard/context";
import { loadBlended, type BlendedData } from "@/lib/dashboard/marketing-data";
import { loadShipments, type ShipmentData } from "@/lib/dashboard/operations-data";
import { loadSales, type SalesData } from "@/lib/dashboard/sales-data";
import { COMPARE_LABELS, addDays, comparedWith, todayInTimezone } from "@/lib/date-range";
import { hrefWithFilters } from "@/lib/filter-links";
import { OVERVIEW_KPI_GROUPS, type KpiDef } from "@/lib/kpis";
import { kpiGridClass } from "@/lib/kpi-grid";
import { checkRequirements, type Coverage } from "@/lib/requirements";
import { filtersToSearchParams } from "@/lib/date-range";

function missingReason(kpi: KpiDef, coverage: Coverage): string {
  const unmet = checkRequirements(kpi, coverage)
    .filter((check) => !check.met)
    .map((check) => check.label);
  return unmet.length ? `Needs ${unmet.join(" · ")}` : "Not calculated yet";
}

// The Overview's sales and marketing tiles come from their metrics; the others stay empty until their data and metrics exist.
const SALES_KEYS = new Set(["revenue", "net_revenue", "orders", "units", "aov"]);
const MARKETING_KEYS = new Set(["ad_spend", "roas", "cac", "mer", "delivered_roas"]);
const OPERATIONS_KEYS = new Set(["rto_rate"]);

export default async function OverviewPage(props: PageProps<"/">) {
  const ctx = await dashboardContext("/", props.searchParams);
  // The Overview is open to everyone signed in, so there is always a context.
  if (!ctx) return null;
  const { user, granted, business, filters, scope, query } = ctx;
  // A person who can only work the call list has nothing to look at here: take them to it.
  if (user.permissions.length === 1 && user.permissions[0] === "work.leads") redirect("/sales/calls");
  const coverage = await getCoverage(user.businessId);

  // Each tile links to a screen, so a role only sees the tiles for screens it can open.
  const groups = OVERVIEW_KPI_GROUPS.map((group) => ({ ...group, kpis: group.kpis.filter((kpi) => canOpen(granted, kpi.href)) })).filter(
    (group) => group.kpis.length > 0,
  );

  const showsSales = groups.some((group) => group.kpis.some((kpi) => SALES_KEYS.has(kpi.key)));
  const sales: SalesData | null = showsSales && coverage.shopify ? await loadSales(ctx) : null;
  const showsMarketing = groups.some((group) => group.kpis.some((kpi) => MARKETING_KEYS.has(kpi.key)));
  const marketing: BlendedData | null = showsMarketing && (coverage.meta_ads || coverage.google_ads) ? await loadBlended(ctx) : null;
  const showsOperations = groups.some((group) => group.kpis.some((kpi) => OPERATIONS_KEYS.has(kpi.key)));
  const operations: ShipmentData | null = showsOperations && coverage.prozo ? await loadShipments(ctx) : null;
  const carried = filtersToSearchParams(filters);
  // The revenue picture: net revenue by day against the period before, drawn only where imported orders cover the days.
  let trend: { points: ReturnType<typeof coveredPoints>; compare: ReturnType<typeof coveredCompare> } | null = null;
  if (sales && sales.coverage) {
    const [daily, previousDaily] = await Promise.all([
      salesByDay(user.businessId, ctx.current, scope.range, ctx.timeZone),
      salesByDay(user.businessId, ctx.previous, scope.compare, ctx.timeZone),
    ]);
    const points = coveredPoints(daily, sales.coverage, (day) => day.netRevenue);
    trend = { points, compare: coveredCompare(previousDaily, points, sales.coverage, (day) => day.netRevenue) };
  }

  // How current each source is, for the roles that can open the screen behind it.
  const today = todayInTimezone(ctx.timeZone);
  const attention = await attentionToday(user.businessId, windowOf({ from: addDays(today, -29), to: today }, ctx.timeZone));
  const [orderDays, metaDays, googleDays, shipmentDays, paymentDays, openAlerts] = await Promise.all([
    orderCoverage(user.businessId, ctx.timeZone),
    adCoverage(user.businessId, ["meta"]),
    adCoverage(user.businessId, ["google"]),
    shipmentCoverage(user.businessId, ctx.timeZone),
    paymentCoverage(user.businessId, ctx.timeZone),
    openAlertCount(user.businessId, permissionSet(user)),
  ]);
  const codToConfirm = canOpen(granted, "/sales/cod-confirm") ? await codToConfirmCount(user.businessId, 7, new Date()) : null;
  const health: HealthSource[] = [
    { label: "Shopify orders", href: "/orders", freshness: freshness(orderDays?.to ?? null, today) },
    { label: "Meta ads", href: "/marketing/meta-ads", freshness: freshness(metaDays?.to ?? null, today) },
    { label: "Google ads", href: "/marketing/google-ads", freshness: freshness(googleDays?.to ?? null, today) },
    { label: "Prozo shipments", href: "/operations/shipping", freshness: freshness(shipmentDays?.to ?? null, today) },
    { label: "PayU payments", href: "/payments/transactions", freshness: freshness(paymentDays?.to ?? null, today) },
  ].filter((source) => canOpen(granted, source.href));

  return (
    <>
      <PageHeader
        title="Business performance"
        actions={<PageActions granted={granted} importSources={["shopify", "meta_ads", "google_ads", "prozo", "payu"]} exportIds={[]} query={query} />}
      />
      <ScopeSummary range={scope.range} compare={scope.compare} compareLabel={COMPARE_LABELS[filters.compare.preset]} />

      <StatusStrip sources={health} attention={attention.length} openAlerts={openAlerts} codToConfirm={codToConfirm} />

      {groups.length === 0 && (
        <Notice title="Nothing to show yet">
          Your account doesn&apos;t include any dashboards. Ask someone who manages accounts to give you a role.
        </Notice>
      )}

      <div className="flex flex-col gap-8">
        {groups.map((group) => {
          const tileOf = (key: string) => (SALES_KEYS.has(key) ? sales?.tiles[key] : MARKETING_KEYS.has(key) ? marketing?.tiles[key] : OPERATIONS_KEYS.has(key) ? operations?.tiles[key] : undefined);
          const empty = group.kpis.every((kpi) => (tileOf(kpi.key)?.value ?? null) === null);
          if (empty) {
            return (
              <section key={group.title} aria-labelledby={`kpi-${group.title}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-line px-4 py-3">
                <div>
                  <h2 id={`kpi-${group.title}`} className="text-base font-semibold">{group.title}</h2>
                  <p className="text-sm text-ink-2">{missingReason(group.kpis[0], coverage)}: {group.kpis.map((k) => k.label).join(", ")} will appear here.</p>
                </div>
                {can(user, "admin.users") && <Link href="/settings/connections" className="text-sm font-medium underline underline-offset-2">Connect or import</Link>}
              </section>
            );
          }
          return (
          <Fragment key={group.title}>
          <section aria-labelledby={`kpi-${group.title}`}>
            <h2 id={`kpi-${group.title}`} className="mb-3 text-base font-semibold">
              {group.title}
            </h2>
            <div className={kpiGridClass(group.kpis.length)}>
              {group.kpis.map((kpi) => {
                const tile = SALES_KEYS.has(kpi.key) ? sales?.tiles[kpi.key] : MARKETING_KEYS.has(kpi.key) ? marketing?.tiles[kpi.key] : OPERATIONS_KEYS.has(kpi.key) ? operations?.tiles[kpi.key] : undefined;
                return (
                  <KpiCard
                    key={kpi.key}
                    label={tile?.label ?? kpi.label}
                    href={hrefWithFilters(kpi.href, carried)}
                    unit={kpi.unit}
                    polarity={kpi.polarity}
                    status={tile && tile.value !== null ? tile.status : "missing"}
                    value={tile?.value ?? null}
                    previous={tile?.previous ?? null}
                    compareLabel={comparedWith(filters.compare.preset, scope.compare)}
                    reason={tile ? tile.reason : missingReason(kpi, coverage)}
                  />
                );
              })}
            </div>
          </section>
          {group.kpis.some((kpi) => SALES_KEYS.has(kpi.key)) && trend && (
            <section aria-labelledby="trend-title" className="rounded-xl border border-line bg-surface p-4">
              <h2 id="trend-title" className="mb-3 text-base font-semibold">Net revenue by day <span className="text-sm font-normal text-ink-2">· dashed line is the period before</span></h2>
              <LineChart label="Net revenue by day" points={trend.points} compare={trend.compare} format={(value) => formatInr(value)} />
            </section>
          )}
          </Fragment>
          );
        })}
      </div>

      {(sales || marketing || operations) && (
        <div className="mt-6 flex flex-col gap-3">
          {sales && <PeriodNotice range={scope.range} coverage={sales.coverage} />}
          {marketing && <PeriodNotice range={scope.range} coverage={marketing.adCoverage} what="ad figures" />}
          {operations && <PeriodNotice range={scope.range} coverage={operations.coverage} what="shipments" />}
        </div>
      )}


      <div className="mt-10 grid gap-4 lg:grid-cols-2">
        <AttentionCard items={attention} />
        {health.length > 0 && <DataHealth sources={health} brandName={business.name} />}
      </div>

      {/* Setting up the data sources is an admin's job, so the first-run checklist is theirs to see. */}
      {can(user, "admin.users") && <SetupChecklist coverage={coverage} business={business} />}
    </>
  );
}
