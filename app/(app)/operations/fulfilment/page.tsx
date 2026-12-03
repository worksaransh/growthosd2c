import { DataTable } from "@/components/ui/DataTable";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { OperationsPage } from "@/features/operations/OperationsPage";
import { dashboardContext } from "@/lib/dashboard/context";
import { formatDays, formatInr, formatInteger, formatPercent } from "@/lib/format";
import { costPerShipment, ratio, rtoRate } from "@/lib/metrics/formulas";
import { shipmentsBy, type ShipmentSlice } from "@/lib/metrics/operations";

const dash = "—";
const show = (value: number | null, format: (value: number) => string) => (value === null ? dash : format(value));
/** A courier needs this many parcels before it is called best or worst: three parcels prove nothing. */
const MIN_PARCELS = 30;

function table(caption: string, first: string, rows: ShipmentSlice[]) {
  return (
    <DataTable
      caption={caption}
      rows={rows}
      rowKey={(row) => row.key}
      columns={[
        { key: "name", header: first, render: (row) => <span className="font-medium">{row.key}</span> },
        { key: "shipments", header: "Shipments", align: "right", render: (row) => formatInteger(row.shipments) },
        { key: "delivered", header: "Delivered", align: "right", render: (row) => show(ratio(row.delivered, row.shipments), formatPercent) },
        { key: "rto", header: "RTO rate", align: "right", render: (row) => show(rtoRate(row.rto, row.delivered), formatPercent) },
        { key: "days", header: "Delivery time", align: "right", hideOnNarrow: true, render: (row) => show(row.avgDeliveryDays, formatDays) },
        { key: "per", header: "Per shipment", align: "right", hideOnNarrow: true, render: (row) => (row.shipmentsWithCost === 0 ? dash : formatInr(costPerShipment(row.cost, row.shipmentsWithCost) ?? 0)) },
      ]}
    />
  );
}

export default async function FulfilmentPage(props: PageProps<"/operations/fulfilment">) {
  const ctx = await dashboardContext("/operations/fulfilment", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, current } = ctx;

  return (
    <OperationsPage
      ctx={ctx}
      path="/operations/fulfilment"
      exportIds={["shipments"]}
      showsRates
      render={async (data) => {
        if (data.covered === "none" || data.current.shipments === 0) return <Notice tone="info" title="No shipments in this period">Import the Prozo shipments report, or pick a period that has parcels.</Notice>;
        const [warehouses, companies, modes] = await Promise.all([
          shipmentsBy(user.businessId, current, "warehouse"),
          shipmentsBy(user.businessId, current, "courier_company"),
          shipmentsBy(user.businessId, current, "service_mode"),
        ]);
        // Best and worst by RTO rate among couriers with enough parcels, so a courier with a handful of parcels can't top the list.
        const ranked = companies
          .filter((c) => c.shipments >= MIN_PARCELS)
          .map((c) => ({ key: c.key, shipments: c.shipments, rate: rtoRate(c.rto, c.delivered) }))
          .filter((c): c is { key: string; shipments: number; rate: number } => c.rate !== null)
          .sort((a, b) => a.rate - b.rate);
        const best = ranked[0];
        const worst = ranked[ranked.length - 1];

        return (
          <>
            <Notice tone="info" title="How to read this">
              Your parcels come from the Prozo warehouse and ship through couriers booked on Proship. The reports name each courier service as one string, such as Xpressbees_FWD_AIR_REG, and this screen reads it
              apart: the company, and whether it went by air or surface. Return pickups, if any, are counted with the rest. Failed delivery attempts are left out here on purpose: Prozo&apos;s report counts attempts in a way that can include successful deliveries, so that figure is not reliable until the parcels are re-imported.
            </Notice>
            {best && worst && best.key !== worst.key && (
              <Notice tone="info" title="Lowest and highest RTO among couriers with at least 30 parcels">
                {best.key} has the lowest RTO rate ({formatPercent(best.rate)} over {formatInteger(best.shipments)} parcels) and {worst.key} the highest ({formatPercent(worst.rate)} over {formatInteger(worst.shipments)}). Courier RTO also depends on
                where the parcels went and how many were cash on delivery, so check those before moving volume.
              </Notice>
            )}
            <section aria-labelledby="wh-title">
              <h2 id="wh-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">By warehouse</h2>
              {table("Shipments by warehouse", "Warehouse", warehouses)}
            </section>
            <section aria-labelledby="co-title">
              <h2 id="co-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">By courier company</h2>
              {table("Shipments by courier company", "Courier", companies)}
            </section>
            <section aria-labelledby="mode-title">
              <h2 id="mode-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">Air or surface</h2>
              {table("Shipments by air or surface", "Mode", modes)}
            </section>
          </>
        );
      }}
    />
  );
}
