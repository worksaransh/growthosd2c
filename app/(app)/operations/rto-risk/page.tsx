import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { formatDay } from "@/features/imports/format";
import { dashboardContext } from "@/lib/dashboard/context";
import { loadRtoRisk } from "@/lib/dashboard/rto-risk-data";
import { todayInTimezone } from "@/lib/date-range";
import { formatInr, formatInteger } from "@/lib/format";
import { orderCoverage } from "@/lib/metrics/sales";
import { MIN_BACKTEST, PRIOR } from "@/lib/metrics/rto-risk";
import { findModule } from "@/lib/nav";

const PATH = "/operations/rto-risk";

export default async function RtoRiskPage(props: PageProps<"/operations/rto-risk">) {
  const ctx = await dashboardContext(PATH, props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, timeZone } = ctx;
  const coverage = await orderCoverage(user.businessId, timeZone);
  // The newest day the imported orders reach, so a brand whose orders stop a few days ago still shows its latest ones.
  const anchor = coverage?.to ?? todayInTimezone(timeZone);
  const data = await loadRtoRisk(user.businessId, timeZone, anchor);
  const test = data.backtest;

  return (
    <>
      <PageHeader title="RTO risk" description={findModule(PATH)?.description} />
      <div className="flex flex-col gap-6">
        {data.parcels === 0 ? (
          <Notice tone="info" title="Import Prozo shipments first">
            The score is learned from your own delivered and returned parcels. Import the shipments report (Data, Import Center) and it appears here.
          </Notice>
        ) : (
          <>
            <Notice title="What this score is">
              The chance, in percent, that a cash-on-delivery order comes back, estimated from <strong>{formatInteger(data.parcels)}</strong> of your own delivered and returned parcels (
              {formatInteger(data.returned)} returned). It is the share of earlier parcels like it, by pincode, that came back, pulled toward the state and the payment type when a pincode has few
              parcels (it counts as {PRIOR} parcels of evidence). It uses only pincode, state and payment type. It is an estimate from history, not a fact about the order.
            </Notice>

            <section aria-labelledby="check-title" className="rounded-lg border border-line bg-surface p-4">
              <h2 id="check-title" className="text-base font-semibold">
                Does it work on your orders?
              </h2>
              {test.enough ? (
                <div className="mt-2 flex flex-col gap-2 text-sm">
                  <p>
                    Tested on parcels it had not seen: the model was built from your older {formatInteger(test.trainParcels)} parcels and then scored the newest {formatInteger(test.testParcels)}.
                  </p>
                  <dl className="grid gap-3 sm:grid-cols-3">
                    <div className="rounded-lg border border-line p-3">
                      <dt className="text-xs text-muted">Returned overall</dt>
                      <dd className="text-xl font-semibold">{test.baseRate}%</dd>
                    </div>
                    <div className="rounded-lg border border-line p-3">
                      <dt className="text-xs text-muted">Riskiest fifth ({formatInteger(test.topGroupParcels)} parcels)</dt>
                      <dd className="text-xl font-semibold">{test.topGroupRate}%</dd>
                      <dd className="text-xs text-ink-2">{test.lift ? `${test.lift}× the overall rate` : ""}</dd>
                    </div>
                    <div className="rounded-lg border border-line p-3">
                      <dt className="text-xs text-muted">Safest fifth ({formatInteger(test.bottomGroupParcels)} parcels)</dt>
                      <dd className="text-xl font-semibold">{test.bottomGroupRate}%</dd>
                    </div>
                  </dl>
                  <p className="text-ink-2">
                    The higher the riskiest fifth sits above the overall rate, and the lower the safest fifth sits below it, the better the score separates orders that come back from orders that
                    don&apos;t. Parcels still in transit are left out, because their outcome isn&apos;t known yet.
                  </p>
                </div>
              ) : (
                <p className="mt-2 text-sm text-ink-2">
                  Only {formatInteger(test.parcels)} dated parcels so far. At least {MIN_BACKTEST} are needed to test the score on parcels it has not seen, so no accuracy is claimed yet.
                </p>
              )}
            </section>

            <section aria-labelledby="orders-title" className="flex flex-col gap-2">
              <h2 id="orders-title" className="text-xs font-medium uppercase tracking-wide text-muted">
                Recent cash-on-delivery orders, riskiest first
              </h2>
              {data.orders.length === 0 ? (
                <p className="text-sm text-ink-2">No cash-on-delivery orders in the last 14 days of imported orders{coverage ? ` (to ${formatDay(coverage.to)})` : ""}.</p>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-line bg-surface">
                  <table className="w-full min-w-[640px] border-collapse text-sm tabular-nums">
                    <caption className="sr-only">Recent cash-on-delivery orders with their chance of returning</caption>
                    <thead>
                      <tr className="border-b border-line text-left text-xs text-muted">
                        <th scope="col" className="px-3 py-2 font-medium">Order</th>
                        <th scope="col" className="px-3 py-2 font-medium">Placed</th>
                        <th scope="col" className="px-3 py-2 text-right font-medium">Value</th>
                        <th scope="col" className="px-3 py-2 font-medium">Pincode</th>
                        <th scope="col" className="px-3 py-2 text-right font-medium">Chance of returning</th>
                        <th scope="col" className="px-3 py-2 font-medium">Based on</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.orders.map((order) => (
                        <tr key={order.id} className="border-b border-line last:border-0">
                          <th scope="row" className="px-3 py-2 text-left font-medium">{order.orderNumber}</th>
                          <td className="px-3 py-2">{formatDay(order.orderDate.toISOString().slice(0, 10))}</td>
                          <td className="px-3 py-2 text-right">{formatInr(order.total)}</td>
                          <td className="px-3 py-2">{order.pincode ?? "—"}{order.state ? `, ${order.state}` : ""}</td>
                          <td className="px-3 py-2 text-right font-semibold">{order.score.percent}%</td>
                          <td className="px-3 py-2 text-xs text-ink-2">
                            {order.score.returned} of {order.score.parcels} {order.score.level === "pincode" ? "parcels to this pincode" : order.score.level === "state" ? "parcels to this state" : "cash-on-delivery parcels"} came back
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="text-xs text-ink-2">
                {formatInteger(data.ordersScored)} cash-on-delivery orders scored. Parcels aren&apos;t yet tied to orders, so some of these may already have shipped. A high score is a reason to
                confirm the order by call or WhatsApp before it goes out, not a reason to cancel it.
              </p>
            </section>
          </>
        )}
      </div>
    </>
  );
}
