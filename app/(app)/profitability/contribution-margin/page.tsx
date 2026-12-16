import { SignedBars } from "@/components/charts/SignedBars";
import { coveredPoints } from "@/components/charts/points";
import { intersectCoverage } from "@/lib/metrics/coverage";
import { DataTable } from "@/components/ui/DataTable";
import { AccessDenied } from "@/features/access/AccessDenied";
import { KpiGrid } from "@/features/dashboard/KpiGrid";
import { ProfitNotices } from "@/features/profitability/ProfitNotices";
import { ProfitabilityPage } from "@/features/profitability/ProfitabilityPage";
import { StatementTable } from "@/features/profitability/StatementTable";
import { dashboardContext } from "@/lib/dashboard/context";
import { comparedWith } from "@/lib/date-range";
import { formatInr, formatInteger, formatPercent } from "@/lib/format";
import { PROFIT_DEFINITIONS } from "@/lib/metrics/definitions";
import { ratio } from "@/lib/metrics/formulas";
import { adsByDay } from "@/lib/metrics/marketing";
import { contributionBeforeMarketingOf } from "@/lib/metrics/profit-statement";
import { profitByDay, profitByPayment } from "@/lib/metrics/profitability";

const PATH = "/profitability/contribution-margin";
const dash = "—";

const PAYMENT_LABEL: Record<string, string> = { cod: "Cash on delivery", prepaid: "Paid online", unknown: "Payment not known" };
const NOT_HERE = new Set(["Operating profit", "Product contribution"]);

export default async function ContributionMarginPage(props: PageProps<"/profitability/contribution-margin">) {
  const ctx = await dashboardContext(PATH, props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, scope, filters, current, timeZone } = ctx;

  return (
    <ProfitabilityPage
      ctx={ctx}
      path={PATH}
      exportIds={["contribution-daily", "pnl", "product-profitability"]}
      render={async (data) => {
        const statement = data.statement.current;
        const worked = data.ordersCovered !== "none";
        const [days, ads, byPayment] = worked
          ? await Promise.all([profitByDay(user.businessId, current, scope.range, timeZone), adsByDay(user.businessId, scope.range), profitByPayment(user.businessId, current, timeZone)])
          : [[], [], []];
        const spend = new Map(ads.map((day) => [day.day, day.spend]));
        // A day counts only when orders AND ad spend were imported for it (a day with orders and no ad figures would show contribution before marketing as
        // if marketing cost nothing). With no ad figures at all the chart is the contribution before marketing, and the notices above say so.
        const coverage = data.adCoverage ? intersectCoverage([data.orderCoverage, data.adCoverage]) : data.orderCoverage;
        const points = coveredPoints(days, coverage, (day) => contributionBeforeMarketingOf(day) - (spend.get(day.day) ?? 0));
        const tiles = data.tiles;

        return (
          <>
            <KpiGrid
              compareLabel={comparedWith(filters.compare.preset, scope.compare)}
              items={[tiles.contribution, tiles.margin, tiles.before_marketing, tiles.break_even_roas, tiles.kept_revenue, tiles.marketing, tiles.per_order, tiles.rto_revenue]}
            />

            <ProfitNotices statement={statement} shipmentsImported={data.shipmentsImported} />

            <section aria-labelledby="walk-title" className="flex flex-col gap-3">
              <div>
                <h2 id="walk-title" className="text-base font-semibold">
                  From revenue to contribution
                </h2>
                <p className="text-sm text-ink-2">Every cost taken off revenue, with how far to trust it. A cost that couldn&apos;t be known is shown as a dash and listed above, never counted as nothing.</p>
              </div>
              <StatementTable caption="From revenue to contribution" statement={statement} hide={["fixed_expenses", "other_expenses", "operating_profit"]} query={ctx.query} />
              <p className="text-xs text-muted">Rounded to the rupee here; the exports carry the paise. Shopify&apos;s net revenue includes GST: see the last line.</p>
            </section>

            {points.length > 0 && (
              <section aria-labelledby="daily-title" className="rounded-lg border border-line bg-surface p-4">
                <h2 id="daily-title" className="mb-1 text-sm font-semibold">
                  Contribution by day
                </h2>
                <p className="mb-3 text-xs text-ink-2">Each day&apos;s orders with their costs, less that day&apos;s ad spend. A day can lose money when spend runs ahead of the orders it brings.</p>
                <SignedBars label="Contribution by day" points={points} format={formatInr} />
              </section>
            )}

            {byPayment.length > 0 && (
              <section aria-labelledby="payment-title" className="flex flex-col gap-3">
                <div>
                  <h2 id="payment-title" className="text-base font-semibold">
                    Cash on delivery against paid online
                  </h2>
                  <p className="text-sm text-ink-2">The same costs, before marketing, for each way of paying. Orders that come back cost a parcel both ways and bring in nothing.</p>
                </div>
                <DataTable
                  caption="Contribution before marketing by payment type"
                  rows={byPayment}
                  rowKey={(row) => row.key}
                  columns={[
                    { key: "type", header: "Payment", render: (row) => <span className="font-medium">{PAYMENT_LABEL[row.key] ?? row.key}</span> },
                    { key: "kept", header: "Orders kept", align: "right", render: (row) => formatInteger(row.keptOrders) },
                    {
                      key: "rto",
                      header: "Came back (RTO)",
                      align: "right",
                      render: (row) => (data.shipmentsImported ? `${formatInteger(row.rtoOrders)} (${formatPercent(ratio(row.rtoOrders, row.rtoOrders + row.keptOrders) ?? 0, 1)})` : dash),
                    },
                    { key: "revenue", header: "Revenue kept", align: "right", render: (row) => formatInr(row.keptRevenue) },
                    { key: "contribution", header: "Contribution before marketing", align: "right", render: (row) => formatInr(contributionBeforeMarketingOf(row)) },
                    {
                      key: "margin",
                      header: "Margin",
                      align: "right",
                      render: (row) => {
                        const margin = ratio(contributionBeforeMarketingOf(row), row.keptRevenue);
                        return margin === null ? dash : formatPercent(margin, 1);
                      },
                    },
                    {
                      key: "per-order",
                      header: "Per order kept",
                      align: "right",
                      hideOnNarrow: true,
                      render: (row) => (row.keptOrders === 0 ? dash : formatInr(contributionBeforeMarketingOf(row) / row.keptOrders)),
                    },
                  ]}
                />
              </section>
            )}

            <details className="rounded-lg border border-line bg-surface px-4 py-3 text-sm">
              <summary className="cursor-pointer font-medium">How this is calculated</summary>
              <dl className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-[14rem_1fr]">
                {PROFIT_DEFINITIONS.filter(([term]) => !NOT_HERE.has(term)).map(([term, definition]) => (
                  <div key={term} className="contents">
                    <dt className="font-medium">{term}</dt>
                    <dd className="text-ink-2">{definition}</dd>
                  </div>
                ))}
              </dl>
            </details>
          </>
        );
      }}
    />
  );
}
