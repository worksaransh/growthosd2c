import type { ReactNode } from "react";
import { Notice } from "@/components/ui/Notice";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { PeriodNotice } from "@/features/dashboard/PeriodNotice";
import { ModuleEmptyState } from "@/features/modules/ModuleEmptyState";
import { importableSources } from "@/lib/access/permissions";
import { getCoverage } from "@/lib/coverage";
import type { DashboardContext } from "@/lib/dashboard/context";
import { loadShipments, type ShipmentData } from "@/lib/dashboard/operations-data";
import type { ExportId } from "@/lib/export/catalog";
import { formatPercent } from "@/lib/format";
import { findModule } from "@/lib/nav";

type Props = {
  ctx: DashboardContext;
  path: string;
  exportIds: ExportId[];
  /** Whether the screen shows delivery and return rates, so it should warn that parcels still on their way will move them. */
  showsRates?: boolean;
  render: (data: ShipmentData) => ReactNode | Promise<ReactNode>;
};

/** What every Operations screen has around its own content: the header, the empty state, and the notices about what the shipments cover. */
export async function OperationsPage({ ctx, path, exportIds, showsRates = false, render }: Props) {
  const data = await loadShipments(ctx);
  const header = <DashboardHeader ctx={ctx} path={path} importSources={["prozo"]} exportIds={exportIds} hasData={data.coverage !== null} />;
  if (data.coverage === null) {
    return (
      <>
        {header}
        <ModuleEmptyState module={findModule(path)!} coverage={await getCoverage(ctx.user.businessId)} uploadSources={importableSources(ctx.granted)} />
      </>
    );
  }

  return (
    <>
      {header}
      <div className="flex flex-col gap-8">
        <PeriodNotice range={ctx.scope.range} coverage={data.coverage} what="shipments" />
        {showsRates && data.unfinished !== null && data.unfinished >= 0.1 && (
          <Notice tone="info" title={`${formatPercent(data.unfinished, 0)} of this period's parcels are still on their way`}>
            Delivery and return rates are worked out only over parcels whose journey has ended, so they keep moving as these arrive. Compare periods that are a few weeks old for rates you can rely on.
          </Notice>
        )}
        {await render(data)}
      </div>
    </>
  );
}
