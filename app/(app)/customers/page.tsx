import { BarList } from "@/components/charts/BarList";
import { DataTable } from "@/components/ui/DataTable";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { CohortTable } from "@/features/customers/CohortTable";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { KpiGrid } from "@/features/dashboard/KpiGrid";
import { PeriodNotice } from "@/features/dashboard/PeriodNotice";
import { formatDay } from "@/features/imports/format";
import { ModuleEmptyState } from "@/features/modules/ModuleEmptyState";
import { importableSources } from "@/lib/access/permissions";
import { getCoverage } from "@/lib/coverage";
import { dashboardContext } from "@/lib/dashboard/context";
import { comparedWith, todayInTimezone } from "@/lib/date-range";
import { formatInr, formatInteger } from "@/lib/format";
import { SALES_DEFINITIONS } from "@/lib/metrics/definitions";
import { ratio, repeatRate } from "@/lib/metrics/formulas";
import { cohortTable } from "@/lib/metrics/cohorts";
import { comparable, periodCoverage, type KpiItem } from "@/lib/metrics/kpis";
import { customerList, customerSummary, orderCoverage, salesSummary } from "@/lib/metrics/sales";
import { findModule } from "@/lib/nav";

const TOP = 25;

export default async function CustomersPage(props: PageProps<"/customers">) {
  const ctx = await dashboardContext("/customers", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, granted, timeZone, filters, scope, current, previous } = ctx;
  const appModule = findModule("/customers")!;

  const coverage = await orderCoverage(user.businessId, timeZone);
  const header = <DashboardHeader ctx={ctx} path="/customers" importSources={["shopify"]} exportIds={["customers"]} hasData={coverage !== null} />;
  if (!coverage) {
    return (
      <>
        {header}
        <ModuleEmptyState module={appModule} coverage={await getCoverage(user.businessId)} uploadSources={importableSources(granted)} />
      </>
    );
  }

  const covered = periodCoverage(scope.range, coverage);
  const previousCovered = periodCoverage(scope.compare, coverage);
  const [now, before, sales, salesBefore, top, cohorts] = await Promise.all([
    customerSummary(user.businessId, current),
    customerSummary(user.businessId, previous),
    salesSummary(user.businessId, current),
    salesSummary(user.businessId, previous),
    customerList(user.businessId, current, TOP),
    cohortTable(user.businessId, timeZone, todayInTimezone(timeZone)),
  ]);

  // "New" is judged against the order history that was imported, so it can't be trusted for a period that starts where the history does.
  const historyBefore = scope.range.from > coverage.from;
  const exactStatus = covered === "complete" ? "calculated" : "partial";
  // A change is shown only when both periods are whole, as on every other screen.
  const compared = (value: number | null): number | null => (comparable(covered, previousCovered) ? value : null);
  const tile = (key: string, label: string, unit: KpiItem["unit"], value: number | null, previousValue: number | null, status: KpiItem["status"]): KpiItem =>
    covered === "none"
      ? { key, label, unit, polarity: "higher_is_better", value: null, previous: null, status: "missing", reason: "No orders in this period" }
      : { key, label, unit, polarity: "higher_is_better", value, previous: compared(previousValue), status, reason: value === null ? "Not enough orders to work this out" : undefined };

  const items: KpiItem[] = [
    tile("customers", "Customers who bought", "integer", now.customers, before.customers, covered === "complete" ? "actual" : "partial"),
    tile("new", "New customers", "integer", now.newCustomers, before.newCustomers, historyBefore ? exactStatus : "partial"),
    tile("returning", "Returning customers", "integer", now.returningCustomers, before.returningCustomers, historyBefore ? exactStatus : "partial"),
    tile("repeat", "Repeat customers", "percent", repeatRate(now.repeatCustomers, now.customers), repeatRate(before.repeatCustomers, before.customers), exactStatus),
    tile("per_order", "Orders per customer", "ratio", ratio(sales.netOrders - now.anonymousOrders, now.customers), ratio(salesBefore.netOrders - before.anonymousOrders, before.customers), exactStatus),
    tile("per_customer", "Net revenue per customer", "inr", ratio(sales.netRevenue, now.customers), ratio(salesBefore.netRevenue, before.customers), exactStatus),
  ];

  return (
    <>
      {header}
      <div className="flex flex-col gap-8">
        <PeriodNotice range={scope.range} coverage={coverage} />
        {covered !== "none" && !historyBefore && (
          <Notice tone="warning" title="New and returning can't be told apart yet">
            This period starts where your imported order history starts, so everyone looks new. Import earlier orders, or look at a later period.
          </Notice>
        )}
        {now.anonymousOrders > 0 && (
          <Notice tone="info" title={`${formatInteger(now.anonymousOrders)} orders have no email or phone`}>
            Those buyers can&apos;t be told apart, so they aren&apos;t counted as customers (their revenue is still in the totals).
          </Notice>
        )}

        <KpiGrid compareLabel={comparedWith(filters.compare.preset, scope.compare)} items={items} />

        {covered !== "none" && (
          <>
            <div className="grid gap-6 md:grid-cols-2">
              <section aria-labelledby="split-title" className="rounded-lg border border-line bg-surface p-4">
                <h2 id="split-title" className="mb-3 text-sm font-semibold">
                  New and returning
                </h2>
                <BarList
                  label="Customers who bought, new and returning"
                  bars={[
                    { label: "New", value: now.newCustomers },
                    { label: "Returning", value: now.returningCustomers },
                  ]}
                  format={formatInteger}
                />
              </section>
              <section aria-labelledby="repeat-title" className="rounded-lg border border-line bg-surface p-4">
                <h2 id="repeat-title" className="mb-3 text-sm font-semibold">
                  One order or more
                </h2>
                <BarList
                  label="Customers by number of orders in all"
                  bars={[
                    { label: "Bought once", value: now.customers - now.repeatCustomers },
                    { label: "Bought two or more times", value: now.repeatCustomers },
                  ]}
                  format={formatInteger}
                />
              </section>
            </div>

            <section aria-labelledby="top-title">
              <h2 id="top-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
                Biggest customers in the period
              </h2>
              <DataTable
                caption="Customers by net revenue in the period"
                rows={top}
                rowKey={(row) => row.id}
                columns={[
                  { key: "who", header: "Customer", render: (row) => <span className="font-medium">{row.name ?? row.email ?? "Unknown"}</span> },
                  { key: "email", header: "Email", hideOnNarrow: true, render: (row) => <span className="text-ink-2">{row.email ?? "—"}</span> },
                  { key: "type", header: "", render: (row) => <span className="text-xs text-muted">{row.isNew ? "New" : "Returning"}</span> },
                  { key: "orders", header: "Orders", align: "right", render: (row) => formatInteger(row.orders) },
                  { key: "net", header: "Net revenue", align: "right", render: (row) => formatInr(row.netRevenue) },
                  { key: "first", header: "First order", hideOnNarrow: true, render: (row) => (row.firstOrderAt ? formatDay(row.firstOrderAt.toISOString().slice(0, 10)) : "—") },
                  { key: "lifetime", header: "Orders in all", align: "right", hideOnNarrow: true, render: (row) => formatInteger(row.lifetimeOrders) },
                ]}
              />
            </section>
          </>
        )}

        {cohorts.rows.length > 0 && (
          <section aria-labelledby="cohort-title" className="flex flex-col gap-3">
            <h2 id="cohort-title" className="text-xs font-medium uppercase tracking-wide text-muted">
              Do customers come back? By month of first order
            </h2>
            <CohortTable rows={cohorts.rows} anonymousOrders={cohorts.anonymousOrders} firstCohort={coverage.from.slice(0, 7)} />
          </section>
        )}

        <details className="rounded-lg border border-line bg-surface px-4 py-3 text-sm">
          <summary className="cursor-pointer font-medium">How this is calculated</summary>
          <dl className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-[14rem_1fr]">
            {[SALES_DEFINITIONS[9], SALES_DEFINITIONS[10]].map(([label, definition]) => (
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
