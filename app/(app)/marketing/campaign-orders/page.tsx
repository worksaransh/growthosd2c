import { DataTable } from "@/components/ui/DataTable";
import { KpiCard } from "@/components/ui/KpiCard";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { dashboardContext } from "@/lib/dashboard/context";
import { formatInr, formatInteger, formatRatio } from "@/lib/format";
import { campaignPayback } from "@/lib/metrics/campaign-orders";
import { hasOrderSources } from "@/lib/metrics/order-sources";
import { windowOf } from "@/lib/metrics/period";

const dash = "—";

export default async function CampaignOrdersPage(props: PageProps<"/marketing/campaign-orders">) {
  const ctx = await dashboardContext("/marketing/campaign-orders", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, scope, timeZone } = ctx;
  const header = <DashboardHeader ctx={ctx} path="/marketing/campaign-orders" importSources={[]} exportIds={[]} hasData={false} />;
  if (!(await hasOrderSources(user.businessId))) {
    return (
      <>
        {header}
        <Notice tone="info" title="No order sources yet">Read GoKwik&apos;s order report (or let Shopify&apos;s journeys sync) so each order carries the campaign it came from. See Order sources.</Notice>
      </>
    );
  }
  const r = await campaignPayback(user.businessId, windowOf(scope.range, timeZone));
  const matchedShare = r.taggedOrders ? r.matchedOrders / r.taggedOrders : null;
  const matchedRevenue = r.rows.reduce((a, x) => a + x.revenue, 0);

  return (
    <>
      {header}
      <div className="flex flex-col gap-8">
        <Notice tone="warning" title="Only campaigns whose link tag equals the campaign name can be matched">
          {r.unmatched.orders > 0
            ? `${formatInteger(r.unmatched.orders)} of ${formatInteger(r.taggedOrders)} Meta-tagged orders (${formatInr(r.unmatched.revenue)}) carry a tag that is not a campaign name, such as an ad-set name, a slug or a numeric id, so they cannot be credited to a campaign below. `
            : "Every Meta-tagged order matched a campaign. "}
          To fix it going forward, tag each ad&apos;s link with <code>utm_campaign={"{{campaign.name}}"}</code> in Meta. Revenue here is what the buyer paid less refunds; it is the buyer&apos;s last visit, not Meta&apos;s own claim.
        </Notice>

        <section aria-label="Campaign payback totals" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard label="Meta spend (campaigns)" unit="inr" polarity="neutral" status="actual" value={r.spend} noComparison />
          <KpiCard label="Matched orders" unit="integer" polarity="higher_is_better" status="actual" value={r.matchedOrders} noComparison />
          <KpiCard label="Matched revenue" unit="inr" polarity="higher_is_better" status="actual" value={matchedRevenue} noComparison />
          <KpiCard label="Orders matched to a campaign" unit="percent" polarity="higher_is_better" status="actual" value={matchedShare} reason="No Meta-tagged orders" noComparison />
        </section>

        <section aria-labelledby="camp-title">
          <h2 id="camp-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">Meta campaigns, biggest spend first</h2>
          <DataTable
            caption="Meta campaigns with their spend and the orders tagged with their name"
            rows={r.rows}
            rowKey={(x) => x.campaign}
            columns={[
              { key: "c", header: "Campaign", render: (x) => <span className="font-medium">{x.campaign}</span> },
              { key: "s", header: "Spend", align: "right", render: (x) => formatInr(x.spend) },
              { key: "o", header: "Orders", align: "right", render: (x) => formatInteger(x.orders) },
              { key: "rev", header: "Revenue", align: "right", hideOnNarrow: true, render: (x) => formatInr(x.revenue) },
              { key: "cpo", header: "Cost per order", align: "right", render: (x) => (x.costPerOrder === null ? dash : formatInr(x.costPerOrder)) },
              { key: "roas", header: "Return on spend", align: "right", render: (x) => (x.roas === null ? dash : `${formatRatio(x.roas)}x`) },
            ]}
          />
        </section>
      </div>
    </>
  );
}
