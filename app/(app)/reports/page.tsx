import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { ReportCard } from "@/features/reports/ReportCard";
import { ScheduleForm } from "@/features/reports/ScheduleForm";
import { ScheduleRow } from "@/features/reports/ScheduleRow";
import { hasAccess } from "@/lib/access/permissions";
import { mailConfigured } from "@/lib/mail/send";
import { brandPeople, listSchedules } from "@/lib/reports/deliver";
import { FREQUENCY_LABEL, type Frequency } from "@/lib/reports/schedule";
import { reportById } from "@/lib/reports/catalog";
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
  const [people, schedules] = await Promise.all([brandPeople(ctx.user.businessId), listSchedules(ctx.user.businessId)]);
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

      {entries.length > 0 && (
        <section aria-labelledby="schedules-title" className="mt-10 flex flex-col gap-4">
          <h2 id="schedules-title" className="text-base font-semibold">Email a report on a schedule</h2>
          {!mailConfigured() && (
            <Notice tone="warning" title="Email isn't set up yet">
              Add SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and SMTP_FROM to the .env file (any mail account works) and restart the app. Until then a schedule is saved but nothing is sent.
            </Notice>
          )}
          <ScheduleForm reports={entries.map(({ report }) => ({ id: report.id, title: report.title }))} people={people} timeZone={ctx.business.timezone} />
          {schedules.length > 0 && (
            <ul className="flex flex-col gap-3">
              {schedules.map((sc) => (
                <ScheduleRow
                  key={sc.id}
                  s={{
                    id: sc.id,
                    title: reportById(sc.reportId)?.title ?? sc.reportId,
                    when: `${FREQUENCY_LABEL[sc.frequency as Frequency] ?? sc.frequency} at ${String(sc.sendHour).padStart(2, "0")}:00`,
                    recipients: sc.recipients,
                    isActive: sc.isActive,
                    owner: sc.owner.name || sc.owner.email,
                    lastLine: sc.lastStatus ? `Last: ${sc.lastStatus.replace("_", " ")}${sc.lastSentAt ? ` on ${sc.lastSentAt.toISOString().slice(0, 10)}` : ""}. ${sc.lastNote ?? ""}` : null,
                    canChange: sc.ownerId === ctx.user.id || hasAccess(new Set(ctx.user.permissions), "admin.users"),
                  }}
                />
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  );
}
