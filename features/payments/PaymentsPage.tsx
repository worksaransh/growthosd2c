import type { ReactNode } from "react";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { PeriodNotice } from "@/features/dashboard/PeriodNotice";
import { ModuleEmptyState } from "@/features/modules/ModuleEmptyState";
import { importableSources } from "@/lib/access/permissions";
import { getCoverage } from "@/lib/coverage";
import type { DashboardContext } from "@/lib/dashboard/context";
import { loadPayments, type PaymentData } from "@/lib/dashboard/payments-data";
import type { ExportId } from "@/lib/export/catalog";
import { findModule } from "@/lib/nav";

type Props = {
  ctx: DashboardContext;
  path: string;
  exportIds: ExportId[];
  render: (data: PaymentData) => ReactNode | Promise<ReactNode>;
};

/** What every Payments screen has around its own content: the header, the empty state, and the notice about what the payments cover. */
export async function PaymentsPage({ ctx, path, exportIds, render }: Props) {
  const data = await loadPayments(ctx);
  const hasAnything = data.coverage !== null || data.refunds !== null || data.settlements !== null;
  const header = <DashboardHeader ctx={ctx} path={path} importSources={["payu"]} exportIds={exportIds} hasData={hasAnything} />;
  if (!hasAnything) {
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
        <PeriodNotice range={ctx.scope.range} coverage={data.coverage} what="transactions" />
        {await render(data)}
      </div>
    </>
  );
}
