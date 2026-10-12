import { KpiCard } from "@/components/ui/KpiCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { ScopeSummary } from "@/components/shell/ScopeSummary";
import { SetupChecklist } from "@/features/overview/SetupChecklist";
import { getBusiness } from "@/lib/business";
import { getCoverage } from "@/lib/coverage";
import { COMPARE_LABELS, filtersToSearchParams, parseFilters, resolveFilters, todayInTimezone } from "@/lib/date-range";
import { hrefWithFilters } from "@/lib/filter-links";
import { OVERVIEW_KPI_GROUPS, type KpiDef } from "@/lib/kpis";
import { checkRequirements, type Coverage } from "@/lib/requirements";
import { requireUser } from "@/lib/session";

function missingReason(kpi: KpiDef, coverage: Coverage): string {
  const unmet = checkRequirements(kpi, coverage)
    .filter((check) => !check.met)
    .map((check) => check.label);
  return unmet.length ? `Needs ${unmet.join(" · ")}` : "Not calculated yet";
}

export default async function OverviewPage(props: PageProps<"/">) {
  const user = await requireUser();
  const [business, coverage, searchParams] = await Promise.all([
    getBusiness(user.businessId),
    getCoverage(user.businessId),
    props.searchParams,
  ]);

  const filters = parseFilters(searchParams);
  const scope = resolveFilters(filters, todayInTimezone(business.timezone), business.financialYearStart);

  return (
    <>
      <PageHeader title="Business performance" />
      <ScopeSummary range={scope.range} compare={scope.compare} compareLabel={COMPARE_LABELS[filters.compare.preset]} />

      <SetupChecklist coverage={coverage} business={business} />

      <div className="flex flex-col gap-8">
        {OVERVIEW_KPI_GROUPS.map((group) => (
          <section key={group.title} aria-labelledby={`kpi-${group.title}`}>
            <h2 id={`kpi-${group.title}`} className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
              {group.title}
            </h2>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(13.5rem,1fr))] gap-3">
              {group.kpis.map((kpi) => (
                <KpiCard
                  key={kpi.key}
                  label={kpi.label}
                  href={hrefWithFilters(kpi.href, filtersToSearchParams(filters))}
                  unit={kpi.unit}
                  polarity={kpi.polarity}
                  // The metrics engine isn't built yet, so there is no value to show. Say so.
                  status="missing"
                  value={null}
                  reason={missingReason(kpi, coverage)}
                />
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
