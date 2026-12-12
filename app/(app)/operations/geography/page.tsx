import { DataTable } from "@/components/ui/DataTable";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { dashboardContext } from "@/lib/dashboard/context";
import { formatInr, formatInteger, formatPercent } from "@/lib/format";
import { geographyByState, worstPincodes } from "@/lib/metrics/geography";
import { windowOf } from "@/lib/metrics/period";
import { ratio } from "@/lib/metrics/formulas";

const dash = "—";
const pct = (a: number, b: number) => (ratio(a, b) === null ? dash : formatPercent(ratio(a, b)!));

export default async function GeographyPage(props: PageProps<"/operations/geography">) {
  const ctx = await dashboardContext("/operations/geography", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, scope, timeZone } = ctx;
  const w = windowOf(scope.range, timeZone);
  const [states, pins] = await Promise.all([geographyByState(user.businessId, w), worstPincodes(user.businessId, w)]);
  const header = <DashboardHeader ctx={ctx} path="/operations/geography" importSources={[]} exportIds={[]} hasData={false} />;
  if (states.length === 0) {
    return (
      <>
        {header}
        <Notice tone="info" title="No orders or parcels in this period">Pick a period with orders, or import Shopify orders and the courier&apos;s shipment report.</Notice>
      </>
    );
  }
  return (
    <>
      {header}
      <div className="flex flex-col gap-8">
        <section aria-labelledby="state-title">
          <h2 id="state-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">By state</h2>
          <DataTable
            caption="Orders, parcels, failed deliveries and returns by state"
            rows={states}
            rowKey={(r) => r.state}
            columns={[
              { key: "s", header: "State", render: (r) => <span className="font-medium">{r.state}</span> },
              { key: "o", header: "Orders", align: "right", render: (r) => formatInteger(r.orders) },
              { key: "rev", header: "Revenue", align: "right", hideOnNarrow: true, render: (r) => formatInr(r.revenue) },
              { key: "p", header: "Parcels", align: "right", render: (r) => formatInteger(r.parcels) },
              { key: "cod", header: "COD share", align: "right", hideOnNarrow: true, render: (r) => pct(r.cod, r.parcels) },
              { key: "f", header: "Failed delivery", align: "right", render: (r) => pct(r.failed, r.parcels) },
              { key: "ret", header: "Returned", align: "right", render: (r) => pct(r.returned, r.parcels) },
            ]}
          />
        </section>
        <section aria-labelledby="pin-title">
          <h2 id="pin-title" className="mb-1 text-xs font-medium uppercase tracking-wide text-muted">Pincodes returning the most parcels (5+ parcels)</h2>
          <p className="mb-3 text-xs text-muted">Candidates for prepaid-only or a call before dispatch. A pincode with few parcels can look worse than it is: read the parcel count too.</p>
          <DataTable
            caption="Pincodes with the most returned parcels"
            rows={pins}
            rowKey={(r) => r.pincode}
            empty="No pincode has 5 or more parcels in this period."
            columns={[
              { key: "pin", header: "Pincode", render: (r) => <span className="font-medium">{r.pincode}</span> },
              { key: "where", header: "Where", render: (r) => [r.city, r.state].filter(Boolean).join(", ") || dash },
              { key: "p", header: "Parcels", align: "right", render: (r) => formatInteger(r.parcels) },
              { key: "cod", header: "COD", align: "right", hideOnNarrow: true, render: (r) => pct(r.cod, r.parcels) },
              { key: "f", header: "Failed delivery", align: "right", render: (r) => pct(r.failed, r.parcels) },
              { key: "ret", header: "Returned", align: "right", render: (r) => `${formatInteger(r.returned)} (${pct(r.returned, r.parcels)})` },
            ]}
          />
        </section>
      </div>
    </>
  );
}
