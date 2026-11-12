import type { ReactNode } from "react";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { PeriodNotice } from "@/features/dashboard/PeriodNotice";
import { ModuleEmptyState } from "@/features/modules/ModuleEmptyState";
import { importableSources } from "@/lib/access/permissions";
import { getCoverage } from "@/lib/coverage";
import type { DashboardContext } from "@/lib/dashboard/context";
import { loadProfit, type ProfitData } from "@/lib/dashboard/profit-data";
import type { ExportId } from "@/lib/export/catalog";
import { findModule } from "@/lib/nav";

type Props = {
  ctx: DashboardContext;
  path: string;
  exportIds: ExportId[];
  render: (data: ProfitData) => ReactNode | Promise<ReactNode>;
};

/** What every profitability screen has around its own content: the header, the empty state, and the notice about what the orders cover. */
export async function ProfitabilityPage({ ctx, path, exportIds, render }: Props) {
  const data = await loadProfit(ctx);
  const header = <DashboardHeader ctx={ctx} path={path} importSources={["shopify", "meta_ads", "google_ads", "prozo", "payu"]} exportIds={exportIds} hasData={data.hasOrders} />;
  if (!data.hasOrders) {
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
        <PeriodNotice range={ctx.scope.range} coverage={data.orderCoverage} what="orders" />
        {await render(data)}
      </div>
    </>
  );
}
