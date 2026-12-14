import Link from "next/link";
import { KpiCard } from "@/components/ui/KpiCard";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { formatDay } from "@/features/imports/format";
import { CallingHoursNotice } from "@/features/leads/CallingHoursNotice";
import { CodDesk, type DeskRow } from "@/features/leads/CodDesk";
import { can, permissionSet } from "@/lib/access/current-user";
import { canOpen } from "@/lib/access/routes";
import { formatInr, formatInteger } from "@/lib/format";
import { codBoard, type CodRow, type CodTab } from "@/lib/leads/cod-confirm";
import { OUTCOME_LABEL } from "@/lib/leads/cod-status";
import { requireUser } from "@/lib/session";

const TABS: { key: CodTab; label: string }[] = [
  { key: "todo", label: "To confirm" },
  { key: "followup", label: "Call-backs" },
  { key: "done", label: "Done" },
];
const DAYS = [3, 7, 14, 30];
const day = (d: Date) => formatDay(d.toISOString().slice(0, 10));

const toDeskRow = (r: CodRow): DeskRow => ({
  id: r.id,
  orderNumber: r.orderNumber,
  name: r.name,
  phone: r.phone,
  noPhoneReason: r.name === null ? "Phone is hidden for your role or not in the order file" : "No phone in the order",
  totalText: formatInr(r.total),
  placedText: day(r.orderDate),
  where: [r.city, r.state].filter(Boolean).join(", ") + (r.pincode ? ` ${r.pincode}` : ""),
  riskPercent: r.risk ? r.risk.percent : null,
  riskText: r.risk ? `${r.risk.percent}% chance it returns (from ${formatInteger(r.risk.parcels)} similar parcels, by ${r.risk.level})` : "No risk score: no shipped parcels to learn from",
  statusText: r.outcome ? `${OUTCOME_LABEL[r.outcome]}${r.calledAt ? ` · ${day(r.calledAt)}` : ""}${r.calledBy ? ` by ${r.calledBy}` : ""}` : null,
  followUpText: r.followUpAt ? `Call back ${day(r.followUpAt)}` : null,
  note: r.note,
});

export default async function CodConfirmPage(props: PageProps<"/sales/cod-confirm">) {
  const user = await requireUser();
  if (!canOpen(permissionSet(user), "/sales/cod-confirm")) return <AccessDenied />;
  const sp = await props.searchParams;
  const tab = TABS.find((t) => t.key === sp.tab)?.key ?? "todo";
  const days = DAYS.includes(Number(sp.days)) ? Number(sp.days) : 7;
  const board = await codBoard(user.businessId, days, tab, can(user, "view.customers") || user.permissions.includes("work.leads"), new Date());
  const href = (t: CodTab, d: number) => `/sales/cod-confirm?tab=${t}&days=${d}`;

  return (
    <>
      <PageHeader title="Confirm COD orders" description="Cash-on-delivery orders that have not shipped yet, riskiest first. Call the buyer, log what they said, and ship only the confirmed ones." />
      <div className="flex flex-col gap-6">
        <CallingHoursNotice />
        <section aria-label="Confirmation results" className="grid gap-3 sm:grid-cols-3">
          <KpiCard label="To confirm" unit="integer" polarity="neutral" status="actual" value={board.counts.todo} noComparison />
          <KpiCard label="Call-backs waiting" unit="integer" polarity="neutral" status="actual" value={board.counts.followup} noComparison />
          <KpiCard label="Done" unit="integer" polarity="neutral" status="actual" value={board.counts.done} noComparison />
        </section>
        {!board.hasModel && (
          <Notice tone="info" title="No risk score yet">
            The risk percentage is learned from your own delivered and returned parcels. Import the Prozo shipments report and it appears here; until then orders are sorted by value.
          </Notice>
        )}
        <Notice tone="info" title="How this list is made">
          Orders paid by cash on delivery, not cancelled, and without a tracking number yet, from the last {days} days. This screen only records the answer; it does not change the order in Shopify, so cancel or ship there.
        </Notice>
        <nav aria-label="Lists" className="flex flex-wrap items-center gap-2">
          {TABS.map((t) => (
            <Link key={t.key} href={href(t.key, days)} aria-current={t.key === tab ? "page" : undefined} className={`rounded-full border px-3 py-1 text-sm ${t.key === tab ? "border-ink bg-ink text-page" : "border-line hover:bg-wash"}`}>
              {t.label} <span className={`tabular-nums ${t.key === tab ? "" : "opacity-70"}`}>{formatInteger(board.counts[t.key])}</span>
            </Link>
          ))}
          <span className="ml-auto flex items-center gap-1 text-xs text-ink-2">
            Orders from the last
            {DAYS.map((d) => (
              <Link key={d} href={href(tab, d)} aria-current={d === days ? "page" : undefined} className={`rounded px-2 py-0.5 ${d === days ? "bg-wash font-medium text-ink" : "hover:bg-wash"}`}>{d}d</Link>
            ))}
          </span>
        </nav>
        {board.rows.length === 0 ? (
          <Notice tone="info" title="Nothing here">
            {tab === "todo" ? "No unshipped cash-on-delivery orders need a call in this period. Read a newer Shopify orders file, or widen the days." : "No orders in this list for these days."}
          </Notice>
        ) : (
          <CodDesk rows={board.rows.map(toDeskRow)} canLog={tab !== "done"} />
        )}
        {board.counts[tab] > board.rows.length && <p className="text-xs text-ink-2">Showing the first {board.rows.length} of {formatInteger(board.counts[tab])}, highest risk first.</p>}
      </div>
    </>
  );
}
