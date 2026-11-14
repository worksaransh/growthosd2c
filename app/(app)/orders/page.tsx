import { BarList } from "@/components/charts/BarList";
import { LineChart } from "@/components/charts/LineChart";
import { coveredCompare, coveredPoints } from "@/components/charts/points";
import { DataTable } from "@/components/ui/DataTable";
import { AccessDenied } from "@/features/access/AccessDenied";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { KpiGrid } from "@/features/dashboard/KpiGrid";
import { PeriodNotice } from "@/features/dashboard/PeriodNotice";
import { SourceCheckNotice } from "@/features/source-check/SourceCheckNotice";
import { formatWhen } from "@/features/imports/format";
import { ModuleEmptyState } from "@/features/modules/ModuleEmptyState";
import { can } from "@/lib/access/current-user";
import { importableSources } from "@/lib/access/permissions";
import { getCoverage } from "@/lib/coverage";
import { dashboardContext } from "@/lib/dashboard/context";
import { loadSales } from "@/lib/dashboard/sales-data";
import { comparedWith } from "@/lib/date-range";
import { formatInr, formatInteger } from "@/lib/format";
import { SALES_DEFINITIONS } from "@/lib/metrics/definitions";
import { orderList, ordersByStatus, salesByDay, salesByPayment } from "@/lib/metrics/sales";
import { findModule } from "@/lib/nav";

const PAYMENT_LABEL: Record<string, string> = { cod: "Cash on delivery", prepaid: "Paid online", unknown: "Not stated" };
const RECENT = 50;

export default async function OrdersPage(props: PageProps<"/orders">) {
  const ctx = await dashboardContext("/orders", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, granted, timeZone, filters, scope, current, previous } = ctx;
  const appModule = findModule("/orders")!;

  const sales = await loadSales(ctx);
  const header = <DashboardHeader ctx={ctx} path="/orders" importSources={["shopify"]} exportIds={["orders"]} hasData={sales.coverage !== null} />;

  if (sales.coverage === null) {
    return (
      <>
        {header}
        <ModuleEmptyState module={appModule} coverage={await getCoverage(user.businessId)} uploadSources={importableSources(granted)} />
      </>
    );
  }

  const personal = can(user, "view.customers");
  const [daily, previousDaily, status, payment, recent] = await Promise.all([
    salesByDay(user.businessId, current, scope.range, timeZone),
    salesByDay(user.businessId, previous, scope.compare, timeZone),
    ordersByStatus(user.businessId, current),
    salesByPayment(user.businessId, current),
    orderList(user.businessId, current, { limit: RECENT, personal }),
  ]);

  const points = coveredPoints(daily, sales.coverage, (day) => day.orders);
  const compare = coveredCompare(previousDaily, points, sales.coverage, (day) => day.orders);
  const { tiles, covered } = sales;

  return (
    <>
      {header}
      <div className="flex flex-col gap-8">
        <PeriodNotice range={scope.range} coverage={sales.coverage} />
        <SourceCheckNotice check={sales.check} />
        <KpiGrid
          compareLabel={comparedWith(filters.compare.preset, scope.compare)}
          items={[tiles.orders, tiles.net_orders, tiles.cancellation_rate, tiles.aov, tiles.upt, tiles.cod_share]}
        />

        {covered !== "none" && (
          <>
            <section aria-labelledby="orders-trend">
              <h2 id="orders-trend" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
                Orders by day
              </h2>
              <div className="rounded-lg border border-line bg-surface p-4">
                <LineChart label="Orders placed by day" points={points} compare={compare} format={(value) => formatInteger(value)} />
              </div>
            </section>

            <div className="grid gap-6 md:grid-cols-2">
              <section aria-labelledby="status-title" className="rounded-lg border border-line bg-surface p-4">
                <h2 id="status-title" className="mb-3 text-sm font-semibold">
                  By payment status
                </h2>
                <BarList label="Orders by payment status" bars={status.map((slice) => ({ label: slice.key.replace(/_/g, " "), value: slice.orders }))} format={formatInteger} />
              </section>
              <section aria-labelledby="payment-title" className="rounded-lg border border-line bg-surface p-4">
                <h2 id="payment-title" className="mb-3 text-sm font-semibold">
                  Cash on delivery or paid online
                </h2>
                <BarList
                  label="Orders by payment method"
                  bars={payment.map((slice) => ({ label: PAYMENT_LABEL[slice.key] ?? slice.key, value: slice.orders, detail: `${formatInr(slice.netRevenue)} net revenue` }))}
                  format={formatInteger}
                />
              </section>
            </div>

            <section aria-labelledby="recent-title">
              <h2 id="recent-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
                Latest {formatInteger(Math.min(RECENT, sales.current.orders))} of {formatInteger(sales.current.orders)} orders
              </h2>
              <DataTable
                caption="The latest orders in the period"
                rows={recent}
                rowKey={(order) => order.id}
                columns={[
                  { key: "order", header: "Order", render: (order) => <span className="font-medium">{order.orderNumber}</span> },
                  { key: "placed", header: "Placed", render: (order) => <span className="whitespace-nowrap">{formatWhen(order.placedAt.toISOString(), timeZone)}</span> },
                  ...(personal ? [{ key: "customer", header: "Customer", hideOnNarrow: true, render: (order: (typeof recent)[number]) => order.customer ?? <span className="text-muted">Unknown</span> }] : []),
                  { key: "payment", header: "Payment", hideOnNarrow: true, render: (order) => PAYMENT_LABEL[order.paymentType] ?? order.paymentType },
                  { key: "state", header: "State", hideOnNarrow: true, render: (order) => order.state || <span className="text-muted">—</span> },
                  { key: "status", header: "Status", render: (order) => (order.cancelled ? "cancelled" : order.financialStatus || "—") },
                  { key: "net", header: "Net revenue", align: "right", render: (order) => formatInr(order.netRevenue) },
                ]}
              />
              <p className="mt-2 text-xs text-muted">Export has every order in the period, with all columns.</p>
            </section>
          </>
        )}

        <details className="rounded-lg border border-line bg-surface px-4 py-3 text-sm">
          <summary className="cursor-pointer font-medium">How this is calculated</summary>
          <dl className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-[14rem_1fr]">
            {[SALES_DEFINITIONS[5], SALES_DEFINITIONS[6], SALES_DEFINITIONS[7], SALES_DEFINITIONS[8]].map(([label, definition]) => (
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
