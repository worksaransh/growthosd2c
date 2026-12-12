import { DataTable } from "@/components/ui/DataTable";
import { KpiCard } from "@/components/ui/KpiCard";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { dashboardContext } from "@/lib/dashboard/context";
import { formatInr, formatInteger, formatPercent } from "@/lib/format";
import { completionByChannel } from "@/lib/metrics/abandoned";
import { messagingBreakdown, messagingCampaigns } from "@/lib/metrics/messaging";

const dash = "—";
const pct = (v: number | null) => (v === null ? dash : formatPercent(v));

export default async function MessagingPage(props: PageProps<"/marketing/messaging">) {
  const ctx = await dashboardContext("/marketing/messaging", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, current } = ctx;
  const header = <DashboardHeader ctx={ctx} path="/marketing/messaging" importSources={[]} exportIds={[]} hasData={false} />;
  const [m, campaigns, completion] = await Promise.all([messagingBreakdown(user.businessId, current), messagingCampaigns(user.businessId, current), completionByChannel(user.businessId, current)]);
  const q = m.quality;
  if (q.orders === 0) return <>{header}<Notice tone="info" title="No orders in this period">Pick a period with orders.</Notice></>;
  const total = m.rows.reduce((s, r) => s + r.orders, 0);
  const totalRev = m.rows.reduce((s, r) => s + r.revenue, 0);
  return (
    <>
      {header}
      <div className="flex flex-col gap-8">
        <Notice tone={q.attributed / q.orders < 0.6 ? "warning" : "info"} title={`Attribution covers ${formatPercent(q.attributed / q.orders)} of orders`}>
          {formatInteger(q.attributed)} of {formatInteger(q.orders)} orders have a recorded visit{q.orders > q.attributed ? <>; the other {formatInteger(q.orders - q.attributed)} are not attributed, so messaging&apos;s real share is likely higher than shown</> : ", so none are left out"}. Of the attributed orders, {formatPercent(q.direct / Math.max(q.attributed, 1))} are Direct (no tag): messages sent without a UTM tag land there.
        </Notice>
        <section aria-label="Messaging totals" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard label="Orders from WhatsApp + KwikEngage" unit="integer" polarity="higher_is_better" status="calculated" value={total} noComparison />
          <KpiCard label="Revenue from them" unit="inr" polarity="higher_is_better" status="calculated" value={totalRev} noComparison />
          <KpiCard label="Share of all orders" unit="percent" polarity="neutral" status="calculated" value={q.orders ? total / q.orders : null} noComparison />
          <KpiCard label="Share of attributed orders" unit="percent" polarity="neutral" status="calculated" value={q.attributed ? total / q.attributed : null} reason="No attributed orders" noComparison />
        </section>
        <section aria-labelledby="ch-title">
          <h2 id="ch-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">By messaging channel (last visit)</h2>
          <DataTable
            caption="Orders by messaging channel"
            rows={m.rows}
            rowKey={(r) => r.channel}
            columns={[
              { key: "c", header: "Channel", render: (r) => <span className="font-medium">{r.channel === "Kwikengage" ? "KwikEngage" : r.channel}</span> },
              { key: "o", header: "Orders", align: "right", render: (r) => formatInteger(r.orders) },
              { key: "r", header: "Revenue", align: "right", render: (r) => formatInr(r.revenue) },
              { key: "a", header: "Average order", align: "right", hideOnNarrow: true, render: (r) => (r.aov === null ? dash : formatInr(r.aov)) },
              { key: "so", header: "% of all orders", align: "right", render: (r) => pct(r.shareOfOrders) },
              { key: "sa", header: "% of attributed", align: "right", render: (r) => pct(r.shareOfAttributed) },
              { key: "sr", header: "% of revenue", align: "right", hideOnNarrow: true, render: (r) => pct(r.shareOfRevenue) },
              { key: "cod", header: "COD share", align: "right", hideOnNarrow: true, render: (r) => (r.orders ? formatPercent(r.codOrders / r.orders) : dash) },
              { key: "st", header: "First visit here", align: "right", hideOnNarrow: true, render: (r) => formatInteger(r.startedHere) },
              { key: "ce", header: "Closed elsewhere", align: "right", hideOnNarrow: true, render: (r) => formatInteger(r.closedElsewhere) },
            ]}
          />
          <p className="mt-2 text-xs text-muted">&ldquo;First visit here&rdquo; counts orders where this channel started the buyer&apos;s journey; &ldquo;closed elsewhere&rdquo; are those another channel finished. Message cost isn&apos;t loaded, so there is no ROAS for messaging yet.</p>
        </section>
        <section aria-labelledby="cp-title">
          <h2 id="cp-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">Message flows and campaigns</h2>
          <DataTable
            caption="Campaigns behind messaging orders"
            rows={campaigns}
            rowKey={(r) => `${r.channel}|${r.campaign}`}
            empty="No messaging order in this period carries a campaign name."
            columns={[
              { key: "c", header: "Campaign", render: (r) => <span className="font-medium">{r.campaign}</span> },
              { key: "ch", header: "Channel", render: (r) => (r.channel === "Kwikengage" ? "KwikEngage" : r.channel) },
              { key: "o", header: "Orders", align: "right", render: (r) => formatInteger(r.orders) },
              { key: "r", header: "Revenue", align: "right", render: (r) => formatInr(r.revenue) },
            ]}
          />
        </section>
        <section aria-labelledby="rc-title">
          <h2 id="rc-title" className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">Cart recovery: carts abandoned against orders finished</h2>
          <p className="mb-3 text-xs text-muted">From GoKwik&apos;s abandoned-cart report and Shopify&apos;s last visit, by channel.</p>
          <DataTable
            caption="Carts and orders by channel"
            rows={completion.filter((c) => /kwik|whatsapp/i.test(c.channel))}
            rowKey={(r) => r.channel}
            empty="No abandoned carts are tagged to WhatsApp or KwikEngage in this period."
            columns={[
              { key: "c", header: "Channel", render: (r) => <span className="font-medium">{r.channel}</span> },
              { key: "ca", header: "Carts abandoned", align: "right", render: (r) => formatInteger(r.carts) },
              { key: "o", header: "Orders", align: "right", render: (r) => formatInteger(r.orders) },
              { key: "f", header: "Finished", align: "right", render: (r) => pct(r.completion) },
            ]}
          />
        </section>
      </div>
    </>
  );
}
