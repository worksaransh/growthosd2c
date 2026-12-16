import Link from "next/link";
import { KpiCard } from "@/components/ui/KpiCard";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { DataTable } from "@/components/ui/DataTable";
import { AccessDenied } from "@/features/access/AccessDenied";
import { permissionSet } from "@/lib/access/current-user";
import { canOpen } from "@/lib/access/routes";
import { formatInteger, formatPercent } from "@/lib/format";
import { teamReport } from "@/lib/leads/team";
import { requireUser } from "@/lib/session";

const DAYS = [7, 30, 90];

export default async function TeamResultsPage(props: PageProps<"/sales/team">) {
  const user = await requireUser();
  if (!canOpen(permissionSet(user), "/sales/team")) return <AccessDenied />;
  const sp = await props.searchParams;
  const days = DAYS.includes(Number(sp.days)) ? Number(sp.days) : 30;
  const report = await teamReport(user.businessId, days);
  const best = report.byHour.filter((h) => h.calls >= 5 && h.connectRate !== null).sort((a, b) => (b.connectRate ?? 0) - (a.connectRate ?? 0))[0];
  const maxCalls = Math.max(1, ...report.byHour.map((h) => h.calls));

  return (
    <>
      <PageHeader title="Calling results" description="How each caller and each hour of the day is doing. A call connected when a person answered and said something: anything but no answer and wrong number." />
      <div className="flex flex-col gap-6">
        <nav aria-label="Period" className="flex items-center gap-1 text-xs text-ink-2">
          Last
          {DAYS.map((d) => (
            <Link key={d} href={`/sales/team?days=${d}`} aria-current={d === days ? "page" : undefined} className={`rounded px-2 py-0.5 ${d === days ? "bg-wash font-medium text-ink" : "hover:bg-wash"}`}>{d} days</Link>
          ))}
          <Link href="/sales/calls" className="ml-auto underline">Back to the call list</Link>
        </nav>
        <section aria-label="Totals" className="grid gap-3 sm:grid-cols-3">
          <KpiCard label="Calls logged" unit="integer" polarity="neutral" status="actual" value={report.total.calls} noComparison />
          <KpiCard label="Connected" unit="integer" polarity="higher_is_better" status="actual" value={report.total.connected} noComparison />
          <KpiCard label="Connect rate" unit="percent" polarity="higher_is_better" status="calculated" value={report.total.connectRate} noComparison />
        </section>

        {report.total.calls === 0 ? (
          <Notice tone="info" title="No calls logged yet">Results appear here as the team logs calls on the Sales calls list.</Notice>
        ) : (
          <>
            <section aria-labelledby="by-caller" className="flex flex-col gap-2">
              <h2 id="by-caller" className="text-base font-semibold">By caller</h2>
              <DataTable
                caption="Calls by caller"
                rowKey={(c) => c.userId ?? "none"}
                columns={[
                  { key: "name", header: "Caller", render: (c) => c.name },
                  { key: "assigned", header: "Leads held", align: "right", render: (c) => formatInteger(c.assigned) },
                  { key: "calls", header: "Calls", align: "right", render: (c) => formatInteger(c.calls) },
                  { key: "connected", header: "Connected", align: "right", render: (c) => formatInteger(c.connected) },
                  { key: "rate", header: "Connect rate", align: "right", render: (c) => (c.connectRate === null ? "—" : formatPercent(c.connectRate)) },
                  { key: "interested", header: "Interested", align: "right", render: (c) => formatInteger(c.interested) },
                  { key: "due", header: "Call-backs due", align: "right", render: (c) => formatInteger(c.dueCallbacks) },
                ]}
                rows={report.byCaller}
              />
            </section>
            <section aria-labelledby="by-hour" className="flex flex-col gap-2">
              <h2 id="by-hour" className="text-base font-semibold">By hour of the day (India time)</h2>
              {best && <p className="text-sm text-ink-2">Best connect rate so far: around {String(best.hour).padStart(2, "0")}:00 ({formatPercent(best.connectRate ?? 0)} of {formatInteger(best.calls)} calls). Hours with fewer than 5 calls are not ranked.</p>}
              <ul className="flex flex-col gap-1.5">
                {report.byHour.map((h) => (
                  <li key={h.hour} className="grid grid-cols-[3.5rem_1fr_9rem] items-center gap-3 text-xs">
                    <span className="tabular-nums text-ink-2">{String(h.hour).padStart(2, "0")}:00</span>
                    <span className="h-3 rounded bg-wash" aria-hidden><span className="block h-3 rounded bg-accent/70" style={{ width: `${(h.calls / maxCalls) * 100}%` }} /></span>
                    <span className="tabular-nums">{formatInteger(h.calls)} calls · {h.connectRate === null ? "—" : formatPercent(h.connectRate)} connected</span>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </div>
    </>
  );
}
