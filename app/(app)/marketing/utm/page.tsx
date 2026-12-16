import Link from "next/link";
import { DataTable } from "@/components/ui/DataTable";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { dashboardContext } from "@/lib/dashboard/context";
import { formatInr, formatInteger, formatPercent } from "@/lib/format";
import { ratio } from "@/lib/metrics/formulas";
import { hasOrderSources, sourceCoverage } from "@/lib/metrics/order-sources";
import { windowOf } from "@/lib/metrics/period";
import { NOT_SET, ordersByUtm, utmLabel, type UtmDimension, type UtmModel } from "@/lib/metrics/utm-report";

const dash = "—";
const DIMENSIONS: { key: UtmDimension; label: string }[] = [
  { key: "source", label: "utm_source" },
  { key: "medium", label: "utm_medium" },
  { key: "campaign", label: "utm_campaign" },
  { key: "combo", label: "Source / medium / campaign" },
];
const MODELS: { key: UtmModel; label: string }[] = [
  { key: "last", label: "Last visit" },
  { key: "first", label: "First visit" },
];

export default async function UtmPage(props: PageProps<"/marketing/utm">) {
  const ctx = await dashboardContext("/marketing/utm", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, scope, timeZone } = ctx;
  const header = <DashboardHeader ctx={ctx} path="/marketing/utm" importSources={[]} exportIds={[]} hasData={false} />;

  if (!(await hasOrderSources(user.businessId))) {
    return (
      <>
        {header}
        <Notice tone="info" title="No order sources yet">
          Each order&apos;s utm tags come from Shopify&apos;s record of how the buyer arrived (and GoKwik&apos;s order report). Connect Shopify in <Link className="underline" href="/settings/connections">Settings, Connections</Link> and
          they appear here.
        </Notice>
      </>
    );
  }

  const params = await props.searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const dimension = DIMENSIONS.find((d) => d.key === one(params.by))?.key ?? "source";
  const model = MODELS.find((m) => m.key === one(params.model))?.key ?? "last";
  const dimensionLabel = DIMENSIONS.find((d) => d.key === dimension)?.label ?? "";
  const href = (over: Record<string, string>) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (typeof v === "string") q.set(k, v);
    for (const [k, v] of Object.entries(over)) q.set(k, v);
    return `/marketing/utm?${q.toString()}`;
  };

  const w = windowOf(scope.range, timeZone);
  const [rows, coverage] = await Promise.all([ordersByUtm(user.businessId, w, model, dimension), sourceCoverage(user.businessId, w)]);
  const totalOrders = rows.reduce((s, r) => s + r.orders, 0);
  const totalRevenue = rows.reduce((s, r) => s + r.revenue, 0);
  const untagged = rows.filter((r) => (dimension === "combo" ? !r.source && !r.medium && !r.campaign : utmLabel(r, dimension) === NOT_SET)).reduce((s, r) => s + r.orders, 0);

  const pill = (active: boolean) => `rounded-full border px-3 py-1 text-sm ${active ? "border-transparent bg-accent text-white" : "border-border hover:bg-surface-2"}`;
  return (
    <>
      {header}
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <div className="flex flex-wrap gap-2">
            {DIMENSIONS.map((d) => (
              <Link key={d.key} href={href({ by: d.key })} className={pill(d.key === dimension)} aria-current={d.key === dimension ? "true" : undefined}>
                {d.label}
              </Link>
            ))}
          </div>
          <div className="flex gap-2">
            {MODELS.map((m) => (
              <Link key={m.key} href={href({ model: m.key })} className={pill(m.key === model)} aria-current={m.key === model ? "true" : undefined}>
                {m.label}
              </Link>
            ))}
          </div>
        </div>

        <Notice tone="info" title="How the tags are read">
          Ad links are tagged by hand, so one thing is often written several ways. Source and medium are compared in lower case with dashes and spaces as underscores (&quot;Facebook&quot; and &quot;facebook&quot;, &quot;paid-social&quot; and
          &quot;paid_social&quot; are one row); a campaign is compared in lower case. Orders with no tag are kept as &quot;{NOT_SET}&quot; so the rows always add up to every order. Revenue is what the buyer paid less refunds; cancelled orders
          are left out.
          {untagged > 0 && ` ${formatInteger(untagged)} of ${formatInteger(totalOrders)} orders have no ${dimension === "combo" ? "tag at all" : dimensionLabel}.`}
        </Notice>
        {coverage.orders > coverage.attributed && (
          <Notice tone="info" title={`Tags are known for ${formatInteger(coverage.attributed)} of ${formatInteger(coverage.orders)} orders in this period`}>
            The rest are orders older than Shopify&apos;s 60-day limit, from a file import, placed by hand, or still being attributed.
          </Notice>
        )}

        <DataTable
          caption={`Orders and revenue by ${dimensionLabel}, ${model} visit`}
          rows={rows}
          rowKey={(r) => utmLabel(r, dimension)}
          columns={[
            { key: "label", header: dimensionLabel, render: (r) => <span className="font-medium">{utmLabel(r, dimension)}</span> },
            { key: "orders", header: "Orders", align: "right", render: (r) => formatInteger(r.orders) },
            { key: "revenue", header: "Revenue", align: "right", render: (r) => formatInr(r.revenue) },
            { key: "aov", header: "Avg order", align: "right", hideOnNarrow: true, render: (r) => (r.orders ? formatInr(r.revenue / r.orders) : dash) },
            {
              key: "share",
              header: "Share of revenue",
              align: "right",
              hideOnNarrow: true,
              render: (r) => {
                const s = ratio(r.revenue, totalRevenue);
                return s === null ? dash : formatPercent(s);
              },
            },
          ]}
        />
      </div>
    </>
  );
}
