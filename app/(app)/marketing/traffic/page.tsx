import Link from "next/link";
import { DataTable } from "@/components/ui/DataTable";
import { KpiCard } from "@/components/ui/KpiCard";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { dashboardContext } from "@/lib/dashboard/context";
import { formatInr, formatPercent } from "@/lib/format";
import { ratio } from "@/lib/metrics/formulas";
import { windowOf } from "@/lib/metrics/period";
import { salesSummary } from "@/lib/metrics/sales";
import { channelConversion } from "@/lib/metrics/channel-conversion";
import { hasTraffic, trafficByChannel, trafficSummary } from "@/lib/metrics/traffic";

const dash = "—";
const number = (n: number) => n.toLocaleString("en-IN");

export default async function TrafficPage(props: PageProps<"/marketing/traffic">) {
  const ctx = await dashboardContext("/marketing/traffic", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, scope, timeZone } = ctx;
  const header = <DashboardHeader ctx={ctx} path="/marketing/traffic" importSources={[]} exportIds={[]} hasData={false} />;

  if (!(await hasTraffic(user.businessId))) {
    return (
      <>
        {header}
        <Notice tone="info" title="No website traffic yet">
          Connect Google Analytics in <Link className="underline" href="/settings/connections">Settings, Connections</Link> and the app reads sessions, users and purchases by day and channel by itself.
        </Notice>
      </>
    );
  }

  const window = windowOf(scope.range, timeZone);
  const [summary, channels, shopify, conversion] = await Promise.all([
    trafficSummary(user.businessId, scope.range),
    trafficByChannel(user.businessId, scope.range),
    salesSummary(user.businessId, window),
    channelConversion(user.businessId, scope.range, window),
  ]);
  if (!summary) {
    return (
      <>
        {header}
        <Notice tone="info" title="No traffic in this period">Google Analytics has nothing saved for these dates. Pick a period it has read.</Notice>
      </>
    );
  }
  const gap = summary.revenue - shopify.netRevenue;

  return (
    <>
      {header}
      <div className="flex flex-col gap-8">
        <Notice tone="warning" title="These are Google Analytics' own numbers">
          Google Analytics counts sessions and purchases with its own rules, so its revenue will not match Shopify&apos;s. It is shown next to your orders, never added to them. Users are added up day by day, so one
          person who visits on several days is counted more than once.
        </Notice>

        <section aria-label="Conversion" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard label="Conversion rate (orders ÷ sessions)" unit="percent" polarity="higher_is_better" status="actual" value={ratio(shopify.netOrders, summary.sessions)} reason="No sessions" noComparison />
          <KpiCard label="Orders (Shopify, not cancelled)" unit="integer" polarity="higher_is_better" status="actual" value={shopify.netOrders} noComparison />
          <KpiCard label="Revenue per session" unit="inr" polarity="higher_is_better" status="actual" value={ratio(shopify.netRevenue, summary.sessions)} reason="No sessions" noComparison />
          <KpiCard label="Sessions per order" unit="integer" polarity="lower_is_better" status="actual" value={shopify.netOrders > 0 ? Math.round(summary.sessions / shopify.netOrders) : null} reason="No orders" noComparison />
        </section>
        <p className="-mt-4 text-xs text-muted">Conversion rate uses Shopify&apos;s real orders over Google Analytics sessions for the same dates, so it is not affected by Google Analytics&apos; own purchase count.</p>

        <section aria-label="Traffic totals" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard label="Sessions" unit="integer" polarity="higher_is_better" status="actual" value={summary.sessions} noComparison />
          <KpiCard label="Users (summed by day)" unit="integer" polarity="higher_is_better" status="actual" value={summary.users > 0 ? summary.users : null} reason="Not in the loaded report" noComparison />
          <KpiCard label="Engaged sessions" unit="percent" polarity="higher_is_better" status="actual" value={summary.sessions ? summary.engagedSessions / summary.sessions : null} reason="No sessions" noComparison />
          <KpiCard label="Purchase rate" unit="percent" polarity="higher_is_better" status="actual" value={summary.sessions && summary.purchases > 0 ? summary.purchases / summary.sessions : null} reason="Not in the loaded report" noComparison />
        </section>

        {conversion.length > 0 && (
          <section aria-labelledby="conv-title">
            <h2 id="conv-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">Conversion rate by channel</h2>
            <DataTable
              caption="Shopify orders over Google Analytics sessions, by channel"
              rows={conversion}
              rowKey={(r) => r.label}
              columns={[
                { key: "c", header: "Channel", render: (r) => <span className="font-medium">{r.label}</span> },
                { key: "s", header: "Sessions", align: "right", render: (r) => number(r.sessions) },
                { key: "o", header: "Orders", align: "right", render: (r) => number(r.orders) },
                { key: "r", header: "Conversion", align: "right", render: (r) => (r.rate === null ? dash : formatPercent(r.rate)) },
                { key: "v", header: "Revenue", align: "right", hideOnNarrow: true, render: (r) => formatInr(r.value) },
                { key: "g", header: "Google Analytics channels", hideOnNarrow: true, render: (r) => r.gaChannels.join(", ") || dash },
              ]}
            />
            <p className="mt-2 text-xs text-muted">
              Orders are Shopify&apos;s, by each buyer&apos;s last visit; sessions are Google Analytics&apos;. The two name channels differently, so they are matched by judgement (the last column shows what was added up). Messaging orders
              (WhatsApp, KwikEngage) have no Google Analytics channel and are left out here; they are on their own screen.
            </p>
          </section>
        )}

        <section aria-labelledby="gap-title">
          <h2 id="gap-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">Google Analytics revenue next to Shopify</h2>
          <DataTable
            caption="Revenue Google Analytics reports against Shopify's net revenue"
            rows={[
              { key: "ga", label: "Google Analytics purchase revenue", value: summary.revenue },
              { key: "shopify", label: "Shopify net revenue", value: shopify.netRevenue },
              { key: "gap", label: "Difference (Google Analytics minus Shopify)", value: gap },
            ]}
            rowKey={(r) => r.key}
            columns={[
              { key: "label", header: "Source", render: (r) => r.label },
              { key: "value", header: "Revenue", align: "right", render: (r) => formatInr(r.value) },
            ]}
          />
        </section>

        <section aria-labelledby="channels-title">
          <h2 id="channels-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">By channel</h2>
          <DataTable
            caption="Website traffic by channel"
            rows={channels}
            rowKey={(r) => r.channel}
            columns={[
              { key: "channel", header: "Channel", render: (r) => r.channel },
              { key: "sessions", header: "Sessions", align: "right", render: (r) => number(r.sessions) },
              { key: "users", header: "Users", align: "right", hideOnNarrow: true, render: (r) => (summary.users > 0 ? number(r.users) : dash) },
              { key: "engaged", header: "Engaged", align: "right", hideOnNarrow: true, render: (r) => { const v = ratio(r.engagedSessions, r.sessions); return v === null ? dash : formatPercent(v); } },
              { key: "purchases", header: "Purchases", align: "right", render: (r) => (summary.purchases > 0 ? number(r.purchases) : dash) },
              { key: "revenue", header: "Revenue", align: "right", render: (r) => formatInr(r.revenue) },
            ]}
          />
        </section>

        <p className="text-xs text-muted">{summary.days} {summary.days === 1 ? "day" : "days"} in this period{summary.latestDay ? `; latest day saved: ${summary.latestDay}` : ""}.</p>
      </div>
    </>
  );
}
