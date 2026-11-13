import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { ReportCard } from "@/features/reports/ReportCard";
import { dashboardContext } from "@/lib/dashboard/context";
import { formatRange } from "@/lib/date-range";
import { buildExportContext } from "@/lib/export/context";
import { findModule } from "@/lib/nav";
import { coverageFor } from "@/lib/reports/build";
import { reportsFor, sourcesOf } from "@/lib/reports/catalog";

const PATH = "/reports";

export default async function ReportsPage(props: PageProps<"/reports">) {
  const ctx = await dashboardContext(PATH, props.searchParams);
  if (!ctx) return <AccessDenied />;
  const appModule = findModule(PATH)!;
  const entries = reportsFor(ctx.granted);
  // How far each kind of file reaches for the dates chosen, worked out once for every card.
  const context = await buildExportContext(ctx.user, ctx.business, ctx.scope.range);
  const coverage = await Promise.all(entries.map((entry) => coverageFor(context, sourcesOf(entry.included))));

  return (
    <>
      <PageHeader title={appModule.title} description={appModule.description} />
      <p className="mb-6 text-sm text-ink-2">
        Each report covers <span className="font-medium text-ink">{formatRange(ctx.scope.range)}</span>, the dates chosen at the top. It is an Excel workbook: one sheet for each part, then a last sheet that says which data is missing or incomplete and how each figure is worked out.
      </p>

      {entries.length === 0 ? (
        <Notice title="Nothing here is available to your role">The reports are built from sheets for Revenue, Marketing, Operations, Payments, Profitability and Data quality, and your role holds none of them. Ask someone who manages accounts if you need one.</Notice>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {entries.map(({ report, included, leftOut }, index) => (
            <ReportCard key={report.id} report={report} included={included} leftOut={leftOut} coverage={coverage[index]} query={ctx.query} />
          ))}
        </ul>
      )}
    </>
  );
}
