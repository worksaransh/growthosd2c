import Link from "next/link";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { MonthlyPnlTable, monthTitle } from "@/features/monthly/MonthlyPnlTable";
import { PlanTable } from "@/features/monthly/PlanTable";
import { can } from "@/lib/access/current-user";
import { dashboardContext } from "@/lib/dashboard/context";
import { monthlyPnl } from "@/lib/dashboard/monthly-pnl";
import { findModule } from "@/lib/nav";
import { orderCoverage } from "@/lib/metrics/sales";

const PATH = "/profitability/monthly-pnl";

export default async function MonthlyPnlPage(props: PageProps<"/profitability/monthly-pnl">) {
  const ctx = await dashboardContext(PATH, props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, timeZone, scope } = ctx;
  const orders = await orderCoverage(user.businessId, timeZone);
  if (orders === null) {
    return (
      <>
        <PageHeader title="Monthly P&L" description={findModule(PATH)?.description} />
        <Notice tone="info" title="Import Shopify orders first">
          Revenue comes from the orders. Import them (Data, Import Center) or connect Shopify on Settings, Connections.
        </Notice>
      </>
    );
  }
  const data = await monthlyPnl(user.businessId, timeZone, scope.range, orders);
  const unbilled = data.months.filter((month) => !data.billedMonths.includes(month));

  return (
    <>
      <DashboardHeader ctx={ctx} path={PATH} importSources={["shopify"]} exportIds={["monthly-pnl", "pnl"]} hasData />
      <div className="flex flex-col gap-5">
        {can(user, "manage.costs") && (
          <div className="flex flex-wrap gap-2">
            <Link href="/profitability/monthly-costs" className="inline-flex h-9 items-center rounded-lg bg-accent px-3.5 text-sm font-medium text-on-accent hover:opacity-90">
              Enter a month&apos;s bills
            </Link>
            <Link href="/profitability/monthly-plan" className="inline-flex h-9 items-center rounded-lg border border-line-strong px-3.5 text-sm font-medium hover:bg-wash">
              Set the monthly plan
            </Link>
          </div>
        )}
        {data.billedMonths.length === 0 ? (
          <Notice tone="warning" title="No bills entered yet">
            Revenue below is from Shopify. Every cost line is missing until the month&apos;s bills (Prozo, GoKwik, ad platforms) are typed in, so there is no profit figure to show.
          </Notice>
        ) : unbilled.length > 0 ? (
          <Notice tone="info" title="Some months have no bills">
            {unbilled.map(monthTitle).join(", ")}: costs are missing there, so those months show revenue only (and any ad spend the platforms reported).
          </Notice>
        ) : null}
        <MonthlyPnlTable months={data.months} rows={data.rows} />
        {data.plan.length > 0 && <PlanTable months={data.months} lines={data.plan} />}
        <p className="text-xs text-ink-2">
          Revenue is ex-GST: Shopify&apos;s amounts include GST, and it is taken out at 18%, so those lines are Calculated. A cost with no bill is shown as a dash, never zero; a total adds only what is
          entered and says how many of its lines that is. † is spend the ad platform reported, used because no bill is entered for the month. * means a whole section of costs is still missing, so
          the result is partial. Hover a figure to see where it came from.
        </p>
      </div>
    </>
  );
}
