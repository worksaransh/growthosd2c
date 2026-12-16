import Link from "next/link";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { MonthlyPlanForm, type PlanMonth } from "@/features/monthly/MonthlyPlanForm";
import { can, permissionSet } from "@/lib/access/current-user";
import { canOpen } from "@/lib/access/routes";
import { getBusiness } from "@/lib/business";
import { plansFor } from "@/lib/costs/monthly-plan";
import { addMonths, startOfMonth, todayInTimezone } from "@/lib/date-range";
import { findModule } from "@/lib/nav";
import { requireUser } from "@/lib/session";

const PATH = "/profitability/monthly-plan";
/** Three months back, so the months being compared are there, and eight ahead: a financial-year-sized run. */
const BACK = 3;
const AHEAD = 8;

export default async function MonthlyPlanPage() {
  const user = await requireUser();
  if (!canOpen(permissionSet(user), PATH)) return <AccessDenied />;
  const business = await getBusiness(user.businessId);
  const first = addMonths(startOfMonth(todayInTimezone(business.timezone)), -BACK);
  const months = Array.from({ length: BACK + AHEAD + 1 }, (_, index) => addMonths(first, index));
  const stored = await plansFor(user.businessId, months);
  const rows: PlanMonth[] = months.map((month) => {
    const plan = stored.get(month);
    return { month: month.slice(0, 7), orders: plan?.orders ?? null, aov: plan?.aov ?? null, marketingPercent: plan?.marketingPercent ?? null };
  });

  return (
    <>
      <PageHeader title="Monthly plan" description={findModule(PATH)?.description} />
      <div className="flex flex-col gap-5">
        {!can(user, "manage.costs") && <Notice title="View only">Your role can see the plan but not change it. Someone with the Costs and expenses permission (Owner, Admin or Finance) can.</Notice>}
        <Notice tone="info" title="What this is">
          The volume plan from your own workbook: orders and average order value for each month, and optionally what share of revenue you plan to spend on marketing. It is only ever shown as a
          Plan, beside the real figures on the{" "}
          <Link href="/profitability/monthly-pnl" className="underline">
            Monthly P&amp;L
          </Link>
          , with the difference. Leave a month empty to have no plan for it.
        </Notice>
        <MonthlyPlanForm months={rows} canEdit={can(user, "manage.costs")} />
      </div>
    </>
  );
}
