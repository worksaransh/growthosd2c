import { PageHeader } from "@/components/ui/PageHeader";
import { DataStatusBadge } from "@/components/ui/DataStatusBadge";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { formatWhen } from "@/features/imports/format";
import { ResultsTable } from "@/features/source-check/ResultsTable";
import { SourceCheckForm } from "@/features/source-check/SourceCheckForm";
import { can } from "@/lib/access/current-user";
import { dashboardContext } from "@/lib/dashboard/context";
import { addMonths, endOfMonth, formatRange, startOfMonth, todayInTimezone } from "@/lib/date-range";
import { findModule } from "@/lib/nav";
import { orderCoverage } from "@/lib/metrics/sales";
import { listChecks } from "@/lib/reconciliation/source-check";

const PATH = "/data/source-check";

export default async function SourceCheckPage(props: PageProps<"/data/source-check">) {
  const ctx = await dashboardContext(PATH, props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, timeZone } = ctx;
  const [coverage, checks] = await Promise.all([orderCoverage(user.businessId, timeZone), listChecks(user.businessId, timeZone)]);
  const lastMonth = addMonths(startOfMonth(todayInTimezone(timeZone)), -1);
  const canRecord = can(user, "admin.users");

  return (
    <>
      <PageHeader title="Source check" description={findModule(PATH)?.description} />
      <div className="flex flex-col gap-6">
        <Notice title="What Verified means here">
          A figure is <strong>Verified</strong> only when someone compared it with the source system&apos;s own report for exactly that period and the two agree. <strong>Mismatch</strong> means they were compared and don&apos;t agree.
          Everything else keeps its own label (Actual, Calculated, Estimated, Partial, Missing): nothing is called Verified because it merely looks right, and an estimate is never Verified. A check stops vouching for a figure the moment the imported orders change.
        </Notice>

        {coverage === null ? (
          <Notice tone="info" title="Import Shopify orders first">
            There is nothing to compare until orders are imported (Data, Import Center), or connected on Settings, Connections.
          </Notice>
        ) : canRecord ? (
          <SourceCheckForm defaultFrom={startOfMonth(lastMonth)} defaultTo={endOfMonth(lastMonth)} />
        ) : (
          <Notice tone="info" title="Only an Owner or an Admin can record a check">
            You can see the checks below. Ask an Owner or an Admin to compare a period with Shopify&apos;s report.
          </Notice>
        )}

        <section aria-labelledby="history-title" className="flex flex-col gap-4">
          <h2 id="history-title" className="text-base font-semibold">
            Checks made
          </h2>
          {checks.length === 0 ? (
            <p className="text-sm text-ink-2">No check has been made yet, so nothing on the dashboard is labelled Verified.</p>
          ) : (
            checks.map((check) => (
              <article key={`${check.range.from}:${check.range.to}`} className="rounded-lg border border-line bg-surface p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">{formatRange(check.range)}</h3>
                  {check.overall === "stale" ? (
                    <span className="inline-flex items-center rounded-full border border-line px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-ink-2" title="The imported orders have changed since this check.">
                      Out of date
                    </span>
                  ) : (
                    <DataStatusBadge status={check.overall} />
                  )}
                </div>
                <p className="mt-1 text-xs text-ink-2">
                  {check.sourceReport}. Checked {formatWhen(check.checkedAt, timeZone)} by {check.checkedBy}.
                </p>
                {check.overall === "stale" && <p className="mt-2 text-sm text-ink-2">The imported orders have changed since this check, so it vouches for nothing now. Compare the period again to get a current result.</p>}
                <div className="mt-3">
                  <ResultsTable results={check.results} />
                </div>
              </article>
            ))
          )}
        </section>
      </div>
    </>
  );
}
