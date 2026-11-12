import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { KpiGrid } from "@/features/dashboard/KpiGrid";
import { PeriodNotice } from "@/features/dashboard/PeriodNotice";
import { ModuleEmptyState } from "@/features/modules/ModuleEmptyState";
import { importableSources } from "@/lib/access/permissions";
import { getCoverage } from "@/lib/coverage";
import { dashboardContext } from "@/lib/dashboard/context";
import { loadShipments } from "@/lib/dashboard/operations-data";
import { comparedWith } from "@/lib/date-range";
import { comparable, periodCoverage, type KpiItem } from "@/lib/metrics/kpis";
import { ratio, rtoRate } from "@/lib/metrics/formulas";
import { orderCoverage, refundSummary } from "@/lib/metrics/sales";
import { findModule } from "@/lib/nav";

export default async function ReturnsPage(props: PageProps<"/operations/returns">) {
  const ctx = await dashboardContext("/operations/returns", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, granted, timeZone, filters, scope, current, previous } = ctx;
  const appModule = findModule("/operations/returns")!;

  const [orders, shipments] = await Promise.all([orderCoverage(user.businessId, timeZone), loadShipments(ctx)]);
  const header = <DashboardHeader ctx={ctx} path="/operations/returns" importSources={["shopify", "prozo"]} exportIds={["shipments"]} hasData={shipments.coverage !== null} />;
  if (orders === null && shipments.coverage === null) {
    return (
      <>
        {header}
        <ModuleEmptyState module={appModule} coverage={await getCoverage(user.businessId)} uploadSources={importableSources(granted)} />
      </>
    );
  }

  const covered = periodCoverage(scope.range, orders);
  const previousCovered = periodCoverage(scope.compare, orders);
  const [now, before] = orders ? await Promise.all([refundSummary(user.businessId, current), refundSummary(user.businessId, previous)]) : [null, null];

  const tile = (key: string, label: string, unit: KpiItem["unit"], value: number | null, previousValue: number | null, status: KpiItem["status"], href: string): KpiItem =>
    !now || covered === "none"
      ? { key, label, unit, polarity: "lower_is_better", value: null, previous: null, status: "missing", reason: orders ? "No orders in this period" : "Needs Shopify orders", href }
      : { key, label, unit, polarity: "lower_is_better", value, previous: comparable(covered, previousCovered) ? previousValue : null, status: covered === "complete" ? status : "partial", reason: value === null ? "Not enough orders to work this out" : undefined, href };

  const refundItems: KpiItem[] = [
    tile("refunded_orders", "Orders with a refund", "integer", now?.refundedOrders ?? null, before?.refundedOrders ?? null, "actual", "/revenue"),
    tile("refund_rate", "Refund rate", "percent", now ? ratio(now.refundedOrders, now.netOrders) : null, before ? ratio(before.refundedOrders, before.netOrders) : null, "calculated", "/revenue"),
    tile("refund_value", "Refunded value", "inr", now?.refundValue ?? null, before?.refundValue ?? null, "actual", "/revenue"),
  ];
  const rtoItems = [shipments.tiles.rto, shipments.tiles.rto_rate];

  return (
    <>
      {header}
      <div className="flex flex-col gap-8">
        <PeriodNotice range={scope.range} coverage={orders} what="orders" />
        {shipments.coverage && <PeriodNotice range={scope.range} coverage={shipments.coverage} what="shipments" />}

        <section aria-labelledby="refunds-title">
          <h2 id="refunds-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
            Refunds on Shopify orders
          </h2>
          <KpiGrid compareLabel={comparedWith(filters.compare.preset, scope.compare)} items={refundItems} />
          <p className="mt-2 text-xs text-muted">
            Orders that stood and had money refunded, as Shopify&apos;s export shows it (shipping and tax excluded: a refund counts up to the items&apos; value after discount). The export carries the refunded amount
            but not the date it was refunded, so refunds count on the day the order was placed.
          </p>
        </section>

        <section aria-labelledby="rto-title">
          <h2 id="rto-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">
            Parcels that came back (RTO)
          </h2>
          {shipments.coverage ? (
            <KpiGrid compareLabel={comparedWith(filters.compare.preset, scope.compare)} items={rtoItems} />
          ) : (
            <Notice tone="info" title="No Prozo shipments imported">
              Import a shipments report to see how many parcels came back undelivered. See the RTO screen for the detail.
            </Notice>
          )}
          {shipments.coverage && shipments.current.shipments > 0 && (
            <p className="mt-2 text-xs text-muted">
              RTO rate = returned ÷ (delivered + returned): {rtoRate(shipments.current.rto, shipments.current.delivered) === null ? "no parcel has finished its journey yet" : "see the RTO screen for the courier and state split"}.
            </p>
          )}
        </section>

        <Notice tone="info" title="Returns after delivery, by product and reason, aren't in any imported report">
          A customer sending something back after it was delivered shows up in Shopify only as a refund, with no product or reason. When a returns report is imported (from Prozo or your returns tool), this screen will show returns by
          product and reason, and what each return cost.
        </Notice>
      </div>
    </>
  );
}
