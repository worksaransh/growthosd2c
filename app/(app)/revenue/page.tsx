import { BarList } from "@/components/charts/BarList";
import { LineChart } from "@/components/charts/LineChart";
import { coveredCompare, coveredPoints } from "@/components/charts/points";
import { ScopeSummary } from "@/components/shell/ScopeSummary";
import { DataStatusBadge } from "@/components/ui/DataStatusBadge";
import { DataTable } from "@/components/ui/DataTable";
import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { KpiGrid } from "@/features/dashboard/KpiGrid";
import { PageActions } from "@/features/dashboard/PageActions";
import { PeriodNotice } from "@/features/dashboard/PeriodNotice";
import { SourceCheckNotice } from "@/features/source-check/SourceCheckNotice";
import { ModuleEmptyState } from "@/features/modules/ModuleEmptyState";
import { importableSources } from "@/lib/access/permissions";
import { getCoverage } from "@/lib/coverage";
import { dashboardContext } from "@/lib/dashboard/context";
import { loadSales } from "@/lib/dashboard/sales-data";
import { COMPARE_LABELS, comparedWith } from "@/lib/date-range";
import { formatInr, formatInteger, formatPercent } from "@/lib/format";
import { SALES_DEFINITIONS } from "@/lib/metrics/definitions";
import { ratio } from "@/lib/metrics/formulas";
import { productTotals, salesByDay, salesByPayment, salesByProduct, salesByState } from "@/lib/metrics/sales";
import { findModule } from "@/lib/nav";

const PAYMENT_LABEL: Record<string, string> = { cod: "Cash on delivery", prepaid: "Paid online", unknown: "Not stated" };

export default async function RevenuePage(props: PageProps<"/revenue">) {
  const ctx = await dashboardContext("/revenue", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, granted, timeZone, filters, scope, current, previous, query } = ctx;
  const appModule = findModule("/revenue")!;

  const sales = await loadSales(ctx);
  const header = (
    <>
      <PageHeader
        title={appModule.title}
        description={appModule.description}
        actions={
          <PageActions
            granted={granted}
            importSources={["shopify"]}
            exportIds={["revenue-daily", "revenue-by-state", "revenue-by-product"]}
            query={query}
            hasData={sales.coverage !== null}
          />
        }
      />
      <ScopeSummary range={scope.range} compare={scope.compare} compareLabel={COMPARE_LABELS[filters.compare.preset]} />
    </>
  );

  if (sales.coverage === null) {
    return (
      <>
        {header}
        <ModuleEmptyState module={appModule} coverage={await getCoverage(user.businessId)} uploadSources={importableSources(granted)} />
      </>
    );
  }

  const [daily, previousDaily, payment, states, products, productSum] = await Promise.all([
    salesByDay(user.businessId, current, scope.range, timeZone),
    salesByDay(user.businessId, previous, scope.compare, timeZone),
    salesByPayment(user.businessId, current),
    salesByState(user.businessId, current, 8),
    salesByProduct(user.businessId, current, 8),
    productTotals(user.businessId, current),
  ]);

  const { current: c, tiles } = sales;
  const hasOrders = sales.covered !== "none";
  const status = sales.covered === "complete" ? undefined : "partial";
  const stepRows = [
    { key: "gross", label: "Gross revenue", sign: "", value: c.gross, status: status ?? "actual", note: "Unit price × quantity, every order placed" },
    { key: "discounts", label: "Discounts", sign: "−", value: c.discounts, status: status ?? "actual", note: "Discount codes and line discounts" },
    { key: "cancellations", label: "Cancellations", sign: "−", value: c.cancellations, status: status ?? "calculated", note: `${formatInteger(c.cancelledOrders)} cancelled orders, taken out in full` },
    { key: "refunds", label: "Refunds", sign: "−", value: c.refunds, status: "partial" as const, note: "Counted on the order date: the export has no refund date" },
    { key: "net", label: "Net revenue", sign: "=", value: c.netRevenue, status: status ?? "calculated", note: "Gross − discounts − cancellations − refunds" },
  ] as const;

  const points = coveredPoints(daily, sales.coverage, (day) => day.netRevenue);
  const compare = coveredCompare(previousDaily, points, sales.coverage, (day) => day.netRevenue);

  return (
    <>
      {header}
      <div className="flex flex-col gap-8">
        <PeriodNotice range={scope.range} coverage={sales.coverage} />
        <SourceCheckNotice check={sales.check} />

        <KpiGrid
          compareLabel={comparedWith(filters.compare.preset, scope.compare)}
          items={[tiles.revenue, tiles.net_revenue, tiles.net_orders, tiles.aov, tiles.discounts, tiles.refunds, tiles.cancellations]}
        />

        {hasOrders && (
          <>
            <section aria-labelledby="walk-title">
              <h2 id="walk-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
                From gross to net
              </h2>
              <DataTable
                caption="Gross revenue to net revenue"
                rows={[...stepRows]}
                rowKey={(row) => row.key}
                columns={[
                  { key: "label", header: "Step", render: (row) => <span className={row.key === "net" ? "font-semibold" : ""}>{row.sign && <span className="mr-2 text-muted">{row.sign}</span>}{row.label}</span> },
                  { key: "value", header: "Amount", align: "right", render: (row) => <span className={row.key === "net" ? "font-semibold" : ""}>{formatInr(row.value)}</span> },
                  { key: "share", header: "Of gross", align: "right", hideOnNarrow: true, render: (row) => { const share = ratio(row.value, c.gross); return share === null ? "—" : formatPercent(share); } },
                  { key: "note", header: "How", hideOnNarrow: true, render: (row) => <span className="text-ink-2">{row.note}</span> },
                  { key: "status", header: "Status", render: (row) => <DataStatusBadge status={row.status} /> },
                ]}
              />
              <p className="mt-2 text-xs text-muted">
                Shipping charged ({formatInr(c.shipping)}) isn&apos;t part of these figures. Prices in India normally include GST ({formatInr(c.taxes)} on these orders).
              </p>
            </section>

            <section aria-labelledby="trend-title">
              <h2 id="trend-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
                Net revenue by day
              </h2>
              <div className="rounded-lg border border-line bg-surface p-4">
                <LineChart label="Net revenue by day" points={points} compare={compare} format={(value) => formatInr(value)} />
              </div>
            </section>

            <div className="grid gap-6 lg:grid-cols-3">
              <section aria-labelledby="payment-title" className="rounded-lg border border-line bg-surface p-4">
                <h2 id="payment-title" className="mb-3 text-sm font-semibold">
                  By payment method
                </h2>
                <BarList label="Net revenue by payment method" bars={payment.map((slice) => ({ label: PAYMENT_LABEL[slice.key] ?? slice.key, value: slice.netRevenue, detail: `${formatInteger(slice.orders)} orders` }))} format={formatInr} />
              </section>
              <section aria-labelledby="state-title" className="rounded-lg border border-line bg-surface p-4">
                <h2 id="state-title" className="mb-3 text-sm font-semibold">
                  Top states
                </h2>
                <BarList label="Net revenue by state" bars={states.map((slice) => ({ label: slice.key, value: slice.netRevenue, detail: `${formatInteger(slice.orders)} orders` }))} format={formatInr} total={c.netRevenue} />
              </section>
              <section aria-labelledby="product-title" className="rounded-lg border border-line bg-surface p-4">
                <h2 id="product-title" className="mb-3 text-sm font-semibold">
                  Top products
                </h2>
                <BarList label="Value by product" bars={products.map((product) => ({ label: product.title ?? product.key, value: product.netOfDiscounts, detail: `${formatInteger(product.units)} units · ${product.sku ?? "no SKU"}` }))} format={formatInr} total={productSum.netOfDiscounts} />
              </section>
            </div>
          </>
        )}

        <details className="rounded-lg border border-line bg-surface px-4 py-3 text-sm">
          <summary className="cursor-pointer font-medium">How this is calculated</summary>
          <dl className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-[14rem_1fr]">
            {SALES_DEFINITIONS.slice(0, 5).map(([label, definition]) => (
              <div key={label} className="contents">
                <dt className="font-medium">{label}</dt>
                <dd className="text-ink-2">{definition}</dd>
              </div>
            ))}
          </dl>
        </details>
      </div>
    </>
  );
}
