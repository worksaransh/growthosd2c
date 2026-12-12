import Link from "next/link";
import { DataTable } from "@/components/ui/DataTable";
import { KpiCard } from "@/components/ui/KpiCard";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { dashboardContext } from "@/lib/dashboard/context";
import { clarityPageSignals, clarityTrafficByDay, claritySnapshot, hasClarity } from "@/lib/metrics/clarity";

const number = (n: number) => n.toLocaleString("en-IN");
const pairs = (o: Record<string, number>, limit = 8) => Object.entries(o).slice(0, limit).map(([key, value]) => ({ key, value }));
const SIGNALS = ["DeadClickCount", "RageClickCount", "QuickbackClick", "ExcessiveScroll", "ScriptErrorCount", "ErrorClickCount"] as const;
const LABEL: Record<string, string> = {
  DeadClickCount: "Dead clicks",
  RageClickCount: "Rage clicks",
  QuickbackClick: "Quick-backs",
  ExcessiveScroll: "Excessive scroll",
  ScriptErrorCount: "Script errors",
  ErrorClickCount: "Error clicks",
};

export default async function BehaviorPage(props: PageProps<"/marketing/behavior">) {
  const ctx = await dashboardContext("/marketing/behavior", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, scope } = ctx;
  const header = <DashboardHeader ctx={ctx} path="/marketing/behavior" importSources={[]} exportIds={[]} hasData={false} />;

  if (!(await hasClarity(user.businessId))) {
    return (
      <>
        {header}
        <Notice tone="info" title="No Clarity data yet">
          Connect Microsoft Clarity in <Link className="underline" href="/settings/connections">Settings, Connections</Link>. Clarity only gives the last 24 hours at a time, so the app reads it once a day and keeps the history from then on.
        </Notice>
      </>
    );
  }

  const [days, signals, snap] = await Promise.all([clarityTrafficByDay(user.businessId, scope.range), clarityPageSignals(user.businessId, scope.range, SIGNALS), claritySnapshot(user.businessId)]);
  const columns = SIGNALS.filter((m) => signals.found.includes(m));

  return (
    <>
      {header}
      <div className="flex flex-col gap-8">
        <Notice tone="warning" title="Clarity's own numbers, and a day is the last 24 hours at the time of the read">
          Each day here is what Clarity reported for the 24 hours before the app read it (in UTC), so days can overlap a little and the history only starts the day Clarity was connected. Sessions are
          Clarity&apos;s count, including bot sessions, and won&apos;t match Google Analytics or Shopify.
        </Notice>

        {snap && (
          <section aria-labelledby="snap-title" className="flex flex-col gap-4">
            <div>
              <h2 id="snap-title" className="text-xs font-medium uppercase tracking-wide text-muted">Last 30 days, as Clarity&apos;s dashboard shows it</h2>
              <p className="mt-1 text-xs text-muted">{snap.window}, read on {snap.day}. It does not follow the period you picked above, and bot sessions ({number(snap.botSessions)}) are left out of the session count.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <KpiCard label="Sessions" unit="integer" polarity="higher_is_better" status="actual" value={snap.sessions} noComparison />
              <KpiCard label="Dead-click sessions" unit="percent" polarity="lower_is_better" status="actual" value={(snap.signals["Dead clicks"]?.pct ?? 0) / 100} noComparison />
              <KpiCard label="Quick-back sessions" unit="percent" polarity="lower_is_better" status="actual" value={(snap.signals["Quick backs"]?.pct ?? 0) / 100} noComparison />
              <KpiCard label="Average scroll depth" unit="percent" polarity="higher_is_better" status="actual" value={snap.scrollDepthPct / 100} noComparison />
            </div>
            <div className="grid gap-6 lg:grid-cols-2">
              <DataTable caption="Actions Clarity recorded, in sessions" rows={pairs(snap.events, 10)} rowKey={(r) => r.key} columns={[{ key: "k", header: "Action", render: (r) => r.key }, { key: "v", header: "Sessions", align: "right", render: (r) => number(r.value) }]} />
              <DataTable caption="Where sessions came from" rows={pairs(snap.referrers)} rowKey={(r) => r.key} columns={[{ key: "k", header: "Referrer", render: (r) => r.key }, { key: "v", header: "Sessions", align: "right", render: (r) => number(r.value) }]} />
              <DataTable caption="Most visited pages" rows={pairs(snap.topPages)} rowKey={(r) => r.key} columns={[{ key: "k", header: "Page", render: (r) => <span className="break-all">{r.key}</span> }, { key: "v", header: "Page views", align: "right", render: (r) => number(r.value) }]} />
              <DataTable caption="Browsers and in-app browsers" rows={pairs(snap.browsers)} rowKey={(r) => r.key} columns={[{ key: "k", header: "Browser", render: (r) => r.key }, { key: "v", header: "Sessions", align: "right", render: (r) => number(r.value) }]} />
            </div>
            <p className="text-xs text-ink-2">
              Page speed score {snap.performance.score}/100 (largest paint {snap.performance.lcpSec}s, interaction {snap.performance.inpMs} ms, layout shift {snap.performance.cls}); {number(snap.jsErrors.total)} script errors, mostly {snap.jsErrors.top}.
            </p>
          </section>
        )}

        <section aria-labelledby="days-title">
          <h2 id="days-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">Sessions by day</h2>
          <DataTable
            caption="Clarity sessions by day"
            rows={days}
            rowKey={(r) => r.day}
            empty="Clarity has no sessions saved for this period."
            columns={[
              { key: "day", header: "Day", render: (r) => r.day },
              { key: "sessions", header: "Sessions", align: "right", render: (r) => number(r.sessions) },
              { key: "bots", header: "Of which bots", align: "right", render: (r) => number(r.botSessions) },
            ]}
          />
        </section>

        <section aria-labelledby="pages-title">
          <h2 id="pages-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">Pages with the most friction</h2>
          {columns.length === 0 ? (
            <Notice tone="info" title="No behavior counts read yet">Clarity&apos;s behavior metrics (dead clicks, rage clicks and so on) were not found in what it returned for this period.</Notice>
          ) : (
            <DataTable
              caption="Sessions with each behavior signal, by page"
              rows={signals.pages}
              rowKey={(r) => r.url}
              columns={[
                { key: "url", header: "Page", render: (r) => <span className="break-all">{r.url}</span> },
                ...columns.map((m) => ({ key: m, header: LABEL[m], align: "right" as const, render: (r: { counts: Record<string, number> }) => number(r.counts[m] ?? 0) })),
              ]}
            />
          )}
        </section>
      </div>
    </>
  );
}
