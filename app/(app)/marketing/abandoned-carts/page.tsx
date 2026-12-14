import Link from "next/link";
import { LineChart } from "@/components/charts/LineChart";
import { DataTable } from "@/components/ui/DataTable";
import { KpiCard } from "@/components/ui/KpiCard";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { dashboardContext } from "@/lib/dashboard/context";
import { formatInr, formatInteger, formatPercent } from "@/lib/format";
import { ratio } from "@/lib/metrics/formulas";
import { eachDay } from "@/lib/metrics/period";
import { abandonedBy, abandonedPerDay, abandonedSummary, completionByChannel, hasAbandonedCarts, type Slice } from "@/lib/metrics/abandoned";
import { windowOf } from "@/lib/metrics/period";
import { cartCrm, cartsWithContact } from "@/lib/metrics/cart-crm";
import { formatDay } from "@/features/imports/format";

const dash = "—";

const OUTCOMES = [
  { key: "bought_after", label: "Bought afterwards" },
  { key: "customer_no_order_since", label: "Known customer, no order since" },
  { key: "not_a_customer", label: "Not a customer yet" },
  { key: "no_contact", label: "No phone or email on the cart" },
] as const;

/** A buyer's name and phone for people who may see customers; otherwise a short code, so two rows can still be told apart. */
function who(name: string | null, phone: string | null, id: string, canSee: boolean): string {
  if (!canSee) return `Buyer ${id.slice(-4)}`;
  const label = [name, phone].filter(Boolean).join(" · ");
  return label || `Not a customer yet (${id.slice(-4)})`;
}

function slices(caption: string, first: string, rows: Slice[], total: number) {
  return (
    <DataTable
      caption={caption}
      rows={rows}
      rowKey={(r) => r.key}
      columns={[
        { key: "k", header: first, render: (r) => <span className="font-medium">{r.key}</span> },
        { key: "carts", header: "Carts", align: "right", render: (r) => formatInteger(r.carts) },
        { key: "value", header: "Value", align: "right", render: (r) => formatInr(r.value) },
        { key: "share", header: "Share of carts", align: "right", hideOnNarrow: true, render: (r) => { const s = ratio(r.carts, total); return s === null ? dash : formatPercent(s); } },
      ]}
    />
  );
}

export default async function AbandonedCartsPage(props: PageProps<"/marketing/abandoned-carts">) {
  const ctx = await dashboardContext("/marketing/abandoned-carts", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, scope, timeZone } = ctx;
  const canSeeBuyers = ctx.granted.has("view.customers");
  const header = <DashboardHeader ctx={ctx} path="/marketing/abandoned-carts" importSources={[]} exportIds={[]} hasData={false} />;

  if (!(await hasAbandonedCarts(user.businessId))) {
    return (
      <>
        {header}
        <Notice tone="info" title="No abandoned carts yet">
          Download GoKwik&apos;s Abandoned Cart report (Admin, Reports) and read it in with <code>npm run import-gokwik-carts</code>. Each brand has its own report. The buyer&apos;s name, address and contact details are not kept; the phone and email are kept only as a one-way fingerprint, to match a cart to an order.
        </Notice>
      </>
    );
  }

  const w = windowOf(scope.range, timeZone);
  const [summary, stages, channels, products, completion, perDay, crm, withContact] = await Promise.all([
    abandonedSummary(user.businessId, w),
    abandonedBy(user.businessId, w, "stage"),
    abandonedBy(user.businessId, w, "channel"),
    abandonedBy(user.businessId, w, "product", 10),
    completionByChannel(user.businessId, w),
    abandonedPerDay(user.businessId, w, timeZone),
    cartCrm(user.businessId, w),
    cartsWithContact(user.businessId, w),
  ]);
  if (summary.carts === 0) {
    return (
      <>
        {header}
        <Notice tone="info" title="No abandoned carts in this period">GoKwik&apos;s report has none for these dates. Pick a period it covers, or read a newer report. See <Link className="underline" href="/settings/connections">Connections</Link>.</Notice>
      </>
    );
  }
  const atPayment = stages.filter((s) => /payment/i.test(s.key)).reduce((a, s) => a + s.carts, 0);

  return (
    <>
      {header}
      <div className="flex flex-col gap-8">
        <Notice tone="warning" title="Carts, not people">
          These are checkouts a buyer started and did not finish, from GoKwik&apos;s own report. One buyer can abandon more than one cart, a buyer who left may well have bought later (see below), and a cart that ended in an order is
          not in this report. Value is the cart total at the time. The report is a snapshot of when it was downloaded.
        </Notice>

        <section aria-label="Abandoned cart totals" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard label="Abandoned carts" unit="integer" polarity="lower_is_better" status="actual" value={summary.carts} noComparison />
          <KpiCard label="Value left in carts" unit="inr" polarity="lower_is_better" status="actual" value={summary.value} noComparison />
          <KpiCard label="Average cart" unit="inr" polarity="neutral" status="actual" value={summary.avgValue} noComparison />
          <KpiCard label="Left at the payment step" unit="percent" polarity="lower_is_better" status="actual" value={summary.carts ? atPayment / summary.carts : null} reason="No carts" noComparison />
        </section>

        <section aria-labelledby="trend-title" className="rounded-lg border border-line bg-surface p-4">
          <h2 id="trend-title" className="mb-3 text-sm font-semibold">Carts abandoned each day</h2>
          <LineChart label="Abandoned carts by day" points={eachDay(scope.range).map((x) => ({ x, y: perDay.get(x) ?? 0 }))} format={(v) => formatInteger(v)} />
        </section>

        <section aria-labelledby="crm-title" className="flex flex-col gap-4">
          <h2 id="crm-title" className="text-xs font-medium uppercase tracking-wide text-muted">Who these buyers are</h2>
          {withContact === 0 ? (
            <Notice tone="info" title="Matching needs the report read again">
              These carts were read before buyers could be matched. Read GoKwik&apos;s Abandoned Cart report again with <code>npm run import-gokwik-carts</code> and each cart is tied to a buyer by a one-way fingerprint of their phone or email; the phone and email themselves are not kept.
            </Notice>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <KpiCard label="Buyers behind the carts" unit="integer" polarity="neutral" status="calculated" value={crm.buyers} reason="No contact details in the report" noComparison />
                <KpiCard label="Buyers with 2+ carts" unit="integer" polarity="lower_is_better" status="calculated" value={crm.repeatBuyers} noComparison />
                <KpiCard label="Carts followed by an order" unit="integer" polarity="higher_is_better" status="calculated" value={crm.outcomes.bought_after.carts} noComparison />
                <KpiCard label="Value of those carts" unit="inr" polarity="neutral" status="calculated" value={crm.outcomes.bought_after.value} noComparison />
              </div>
              <DataTable
                caption="What happened to each abandoned cart"
                rows={OUTCOMES.map((o) => ({ key: o.key, label: o.label, ...crm.outcomes[o.key] }))}
                rowKey={(r) => r.key}
                columns={[
                  { key: "k", header: "Outcome", render: (r) => <span className="font-medium">{r.label}</span> },
                  { key: "c", header: "Carts", align: "right", render: (r) => formatInteger(r.carts) },
                  { key: "v", header: "Value", align: "right", render: (r) => formatInr(r.value) },
                  { key: "s", header: "Share", align: "right", hideOnNarrow: true, render: (r) => { const x = ratio(r.carts, crm.carts); return x === null ? dash : formatPercent(x); } },
                ]}
              />
              <p className="text-xs text-muted">
                A buyer is matched by the phone or email on the cart. &quot;Bought afterwards&quot; means that customer has an order placed after the cart was made, not that the order was the same basket.
                A buyer who has never ordered is not a customer yet and cannot be named. {formatInteger(crm.outcomes.no_contact.carts)} carts had no phone or email.
              </p>

              {crm.repeat.length > 0 && (
                <DataTable
                  caption="Buyers who left more than one cart in this period"
                  rows={crm.repeat}
                  rowKey={(r) => r.id}
                  columns={[
                    { key: "who", header: "Buyer", render: (r) => <span className="font-medium">{who(r.name, r.phone, r.id, canSeeBuyers)}</span> },
                    { key: "carts", header: "Carts", align: "right", render: (r) => formatInteger(r.carts) },
                    { key: "value", header: "Value", align: "right", render: (r) => formatInr(r.value) },
                    { key: "last", header: "Last cart", align: "right", hideOnNarrow: true, render: (r) => formatDay(r.lastAt.toISOString().slice(0, 10)) },
                    { key: "items", header: "Left behind", hideOnNarrow: true, render: (r) => r.products.join(", ") || dash },
                    { key: "status", header: "Since", render: (r) => (r.boughtAfter ? "Bought afterwards" : r.pastOrders > 0 ? `${r.pastOrders} past order${r.pastOrders === 1 ? "" : "s"}, none since` : "Never ordered") },
                  ]}
                />
              )}

              {crm.followUps.length > 0 && (
                <DataTable
                  caption="Customers with a cart still open, largest first: worth a message or a call"
                  rows={crm.followUps}
                  rowKey={(r) => r.id}
                  columns={[
                    { key: "who", header: "Customer", render: (r) => <span className="font-medium">{who(r.name, r.phone, r.id, canSeeBuyers)}</span> },
                    { key: "value", header: "Open carts", align: "right", render: (r) => `${formatInr(r.value)} (${r.cartsLeft})` },
                    { key: "item", header: "Left behind", hideOnNarrow: true, render: (r) => r.product ?? dash },
                    { key: "stage", header: "Left at", hideOnNarrow: true, render: (r) => r.stage ?? dash },
                    { key: "when", header: "When", align: "right", hideOnNarrow: true, render: (r) => formatDay(r.at.toISOString().slice(0, 10)) },
                    { key: "past", header: "Past orders", align: "right", render: (r) => formatInteger(r.pastOrders) },
                  ]}
                />
              )}
              {!canSeeBuyers && <p className="text-xs text-muted">Names and phone numbers are shown only to roles that can open Customers.</p>}
            </>
          )}
        </section>

        <section aria-labelledby="stage-title">
          <h2 id="stage-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">Where buyers left</h2>
          {slices("Abandoned carts by the checkout step they left at", "Step", stages, summary.carts)}
        </section>

        <section aria-labelledby="completion-title">
          <h2 id="completion-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">Checkouts that finished, by channel</h2>
          <DataTable
            caption="Orders placed and carts abandoned by the channel the buyer came through, and the share that finished"
            rows={completion}
            rowKey={(r) => r.channel}
            columns={[
              { key: "channel", header: "Channel", render: (r) => <span className="font-medium">{r.channel}</span> },
              { key: "orders", header: "Orders", align: "right", render: (r) => formatInteger(r.orders) },
              { key: "carts", header: "Abandoned", align: "right", render: (r) => formatInteger(r.carts) },
              { key: "done", header: "Finished", align: "right", render: (r) => (r.completion === null ? dash : formatPercent(r.completion)) },
            ]}
          />
          <p className="mt-2 text-xs text-muted">Orders are counted by the same last-visit channel as the Order sources screen. A channel with few carts and orders says little: read the larger ones.</p>
        </section>

        <section aria-labelledby="channel-title">
          <h2 id="channel-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">Abandoned carts by channel</h2>
          {slices("Abandoned carts by channel", "Channel", channels, summary.carts)}
        </section>

        <section aria-labelledby="product-title">
          <h2 id="product-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">Products left behind most</h2>
          {slices("Abandoned carts by product", "Product", products, summary.carts)}
        </section>
      </div>
    </>
  );
}
