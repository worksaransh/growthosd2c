import { CircleCheck } from "lucide-react";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { PeriodNotice } from "@/features/dashboard/PeriodNotice";
import { DataTable } from "@/components/ui/DataTable";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { ModuleEmptyState } from "@/features/modules/ModuleEmptyState";
import { importableSources } from "@/lib/access/permissions";
import { getCoverage } from "@/lib/coverage";
import { dashboardContext } from "@/lib/dashboard/context";
import { formatInr, formatInteger } from "@/lib/format";
import { findModule } from "@/lib/nav";
import { shipmentCoverage } from "@/lib/metrics/operations";
import { paymentCoverage } from "@/lib/metrics/payments";
import { orderCoverage } from "@/lib/metrics/sales";
import { GAP_INFO as GAPS, GAP_KINDS, reconciliationGaps, reconciliationSummary, type GapKind, type GapRow, type Need } from "@/lib/metrics/reconciliation";

const PATH = "/data/reconciliation";
const SHOWN = 25;

const time = (value: Date) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(value);

export default async function ReconciliationPage(props: PageProps<"/data/reconciliation">) {
  const ctx = await dashboardContext(PATH, props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, current, timeZone } = ctx;
  const [orders, parcels, payments] = await Promise.all([orderCoverage(user.businessId, timeZone), shipmentCoverage(user.businessId, timeZone), paymentCoverage(user.businessId, timeZone)]);
  const header = <DashboardHeader ctx={ctx} path={PATH} importSources={["shopify", "prozo", "payu"]} exportIds={["reconciliation"]} hasData={orders !== null && (parcels !== null || payments !== null)} />;
  if (orders === null || (parcels === null && payments === null)) {
    return (
      <>
        {header}
        <ModuleEmptyState module={findModule(PATH)!} coverage={await getCoverage(user.businessId)} uploadSources={importableSources(ctx.granted)} />
      </>
    );
  }

  const summary = await reconciliationSummary(user.businessId, current);
  const have: Record<Need, boolean> = { parcels: parcels !== null, payments: payments !== null };
  const open = GAP_KINDS.filter((kind) => have[GAPS[kind].needs] && summary.gaps[kind].count > 0);
  const rows: Partial<Record<GapKind, GapRow[]>> = Object.fromEntries(await Promise.all(open.map(async (kind) => [kind, await reconciliationGaps(user.businessId, current, kind, SHOWN)] as const)));
  const skipped = GAP_KINDS.filter((kind) => !have[GAPS[kind].needs]);

  return (
    <>
      {header}
      <div className="flex flex-col gap-8">
        <PeriodNotice range={ctx.scope.range} coverage={orders} what="orders" />
        <Notice title="Nothing here forces the three to agree">
          Shopify&apos;s orders, the courier&apos;s parcels and the gateway&apos;s payments are matched by order number (or Shopify&apos;s payment reference). Where they disagree it is shown, with the records behind it, not smoothed over. A gap is a thing to look at, not always an error.
        </Notice>

        <section aria-labelledby="systems-title" className="flex flex-col gap-3">
          <h2 id="systems-title" className="text-base font-semibold">
            The three systems for this period
          </h2>
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-lg border border-line bg-surface p-4">
              <h3 className="text-sm text-ink-2">Shopify orders</h3>
              <p className="mt-1 text-[1.75rem] font-semibold leading-9">{formatInteger(summary.orders.placed)}</p>
              <p className="text-sm text-ink-2">
                {formatInteger(summary.orders.stood)} stood ({formatInteger(summary.orders.prepaid)} paid online, {formatInteger(summary.orders.cod)} cash on delivery), {formatInteger(summary.orders.cancelled)} cancelled. {formatInr(summary.orders.value)} of order value.
              </p>
            </div>
            <div className="rounded-lg border border-line bg-surface p-4">
              <h3 className="text-sm text-ink-2">Courier parcels (Prozo)</h3>
              {have.parcels ? (
                <>
                  <p className="mt-1 text-[1.75rem] font-semibold leading-9">{formatInteger(summary.parcels.pickedUp)}</p>
                  <p className="text-sm text-ink-2">
                    picked up in the period; {formatInteger(summary.parcels.pickedUp - summary.parcels.unmatched)} tied to a Shopify order, {formatInteger(summary.parcels.unmatched)} not. {formatInteger(summary.withParcel)} of the {formatInteger(summary.orders.stood)} orders that stood have a live parcel.
                  </p>
                </>
              ) : (
                <p className="mt-2 text-sm text-ink-2">No shipments report is imported, so nothing can be compared.</p>
              )}
            </div>
            <div className="rounded-lg border border-line bg-surface p-4">
              <h3 className="text-sm text-ink-2">Gateway payments (PayU)</h3>
              {have.payments ? (
                <>
                  <p className="mt-1 text-[1.75rem] font-semibold leading-9">{formatInteger(summary.payments.successful)}</p>
                  <p className="text-sm text-ink-2">
                    successful payments, {formatInr(summary.payments.amount)}; {formatInteger(summary.payments.successful - summary.payments.unmatched)} tied to a Shopify order, {formatInteger(summary.payments.unmatched)} not. {formatInteger(summary.withPayment)} of the {formatInteger(summary.orders.prepaid)} paid-online orders that stood have one.
                  </p>
                </>
              ) : (
                <p className="mt-2 text-sm text-ink-2">No payments report is imported, so nothing can be compared.</p>
              )}
            </div>
          </div>
        </section>

        {open.length === 0 ? (
          <Notice tone="success" title="No gap found in this period">
            <span className="inline-flex items-center gap-1.5">
              <CircleCheck size={14} aria-hidden /> Every order that stood has what it should in the reports imported, and every parcel and payment has its order.
            </span>
          </Notice>
        ) : (
          open.map((kind) => (
            <section key={kind} aria-labelledby={`gap-${kind}`} className="flex flex-col gap-3">
              <div>
                <h2 id={`gap-${kind}`} className="text-base font-semibold">
                  {GAPS[kind].title} <span className="font-normal text-ink-2">({formatInteger(summary.gaps[kind].count)}{summary.gaps[kind].amount > 0 ? `, ${formatInr(summary.gaps[kind].amount)}` : ""})</span>
                </h2>
                <p className="text-sm text-ink-2">{GAPS[kind].about}</p>
              </div>
              <DataTable
                caption={GAPS[kind].title}
                rows={rows[kind] ?? []}
                rowKey={(row) => `${row.kind}-${row.ref}`}
                columns={[
                  { key: "ref", header: kind === "parcel_no_order" ? "AWB" : kind === "payment_no_order" ? "Payment id" : "Order", render: (row) => <span className="font-medium">{row.ref}</span> },
                  { key: "at", header: "Date", render: (row) => time(row.at) },
                  { key: "amount", header: "Amount", align: "right", render: (row) => (row.amount === null ? "—" : formatInr(row.amount)) },
                  { key: "detail", header: "What disagrees", render: (row) => <span className="text-ink-2">{row.detail}</span> },
                ]}
              />
              {summary.gaps[kind].count > SHOWN && <p className="text-xs text-muted">Showing the {SHOWN} newest of {formatInteger(summary.gaps[kind].count)}. The export has all of them.</p>}
            </section>
          ))
        )}

        {skipped.length > 0 && (
          <Notice title="Not checked for want of a report">
            {skipped.map((kind) => GAPS[kind].title).join("; ")}. Import {have.parcels ? "" : "Prozo's shipments report"}
            {!have.parcels && !have.payments ? " and " : ""}
            {have.payments ? "" : "PayU's transactions report"} to check them.
          </Notice>
        )}
      </div>
    </>
  );
}
