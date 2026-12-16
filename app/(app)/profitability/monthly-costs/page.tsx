import Link from "next/link";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { MonthlyCostsForm, type EnteredLine } from "@/features/monthly/MonthlyCostsForm";
import { monthTitle } from "@/features/monthly/MonthlyPnlTable";
import { can, permissionSet } from "@/lib/access/current-user";
import { canOpen } from "@/lib/access/routes";
import { getBusiness } from "@/lib/business";
import { monthlyCostsFor } from "@/lib/costs/monthly";
import { addMonths, endOfMonth, startOfMonth, todayInTimezone } from "@/lib/date-range";
import { adsByChannel } from "@/lib/metrics/marketing";
import { findModule } from "@/lib/nav";
import { requireUser } from "@/lib/session";

const PATH = "/profitability/monthly-costs";
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export default async function MonthlyCostsPage(props: PageProps<"/profitability/monthly-costs">) {
  const user = await requireUser();
  if (!canOpen(permissionSet(user), PATH)) return <AccessDenied />;
  const [business, params] = await Promise.all([getBusiness(user.businessId), props.searchParams]);
  const today = todayInTimezone(business.timezone);
  const asked = typeof params.month === "string" && MONTH.test(params.month) ? params.month : null;
  // The newest month with a full set of days is the one most often being entered.
  const month = asked ?? addMonths(startOfMonth(today), -1).slice(0, 7);
  const first = `${month}-01`;
  const choices = Array.from({ length: 12 }, (_, index) => addMonths(startOfMonth(today), -index).slice(0, 7));
  if (!choices.includes(month)) choices.push(month);

  const [stored, ads] = await Promise.all([monthlyCostsFor(user.businessId, [first]), adsByChannel(user.businessId, { from: first, to: endOfMonth(first) })]);
  const entered: Record<string, EnteredLine> = {};
  for (const [key, entry] of stored.get(first) ?? []) entered[key] = { amount: entry.amount, invoiceTotal: entry.invoiceTotal, sharePercent: entry.sharePercent, invoiceRef: entry.invoiceRef };
  const canEdit = can(user, "manage.costs");

  return (
    <>
      <PageHeader title="Monthly costs" description={findModule(PATH)?.description} />
      <div className="flex flex-col gap-5">
        <nav aria-label="Month" className="flex flex-wrap gap-1.5">
          {choices.map((choice) => (
            <Link
              key={choice}
              href={`${PATH}?month=${choice}`}
              aria-current={choice === month ? "page" : undefined}
              className={`inline-flex h-8 items-center rounded-lg border px-3 text-sm ${choice === month ? "border-accent bg-wash font-semibold text-accent" : "border-line text-ink-2 hover:bg-wash"}`}
            >
              {monthTitle(choice)}
            </Link>
          ))}
        </nav>
        {!canEdit && <Notice title="View only">Your role can see these bills but not change them. Someone with the Costs and expenses permission (Owner, Admin or Finance) can.</Notice>}
        <Notice tone="info" title="How to fill this in">
          Type each bill ex-GST, from the invoice, for the month it is for. A line left empty is removed and shows as missing on the Monthly P&amp;L, never as zero. When an invoice covers two brands, use
          &quot;Shared with another brand?&quot; and give the whole invoice and this brand&apos;s percent. Every change is in the activity log.
        </Notice>
        <MonthlyCostsForm
          key={month}
          month={month}
          entered={entered}
          platform={{ meta: ads.meta.spend > 0 ? ads.meta.spend : null, google: ads.google.spend > 0 ? ads.google.spend : null }}
          canEdit={canEdit}
        />
      </div>
    </>
  );
}
