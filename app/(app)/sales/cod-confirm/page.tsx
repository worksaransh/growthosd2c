import Link from "next/link";
import { KpiCard } from "@/components/ui/KpiCard";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { formatDay } from "@/features/imports/format";
import { CallingHoursNotice } from "@/features/leads/CallingHoursNotice";
import { CodCallForm } from "@/features/leads/CodCallForm";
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
const phoneText = (p: string) => `+91 ${p.slice(0, 5)} ${p.slice(5)}`;
const riskTone = (p: number) => (p >= 35 ? "text-critical" : p >= 20 ? "text-warning" : "text-ink-2");

function Row({ r, tab }: { r: CodRow; tab: CodTab }) {
  return (
    <li className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <p className="font-medium">Order {r.orderNumber}{r.name ? ` · ${r.name}` : ""}</p>
          {r.phone ? (
            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-sm">
              <a href={`tel:+91${r.phone}`} className="font-medium underline">{phoneText(r.phone)}</a>
              <a href={`https://wa.me/91${r.phone}`} target="_blank" rel="noreferrer" className="text-ink-2 underline">WhatsApp</a>
            </p>
          ) : (
            <p className="mt-0.5 text-sm text-ink-2">{r.name === null ? "Phone is hidden for your role or not in the order file" : "No phone in the order"}</p>
          )}
        </div>
        <div className="text-right text-sm">
          <p className="font-medium">{formatInr(r.total)}</p>
          <p className="text-xs text-ink-2">Ordered {day(r.orderDate)}{r.city ? ` · ${r.city}` : ""}{r.state ? `, ${r.state}` : ""}{r.pincode ? ` ${r.pincode}` : ""}</p>
        </div>
      </div>
      <p className="flex flex-wrap gap-x-4 text-xs text-ink-2">
        {r.risk ? (
          <span className={`font-medium ${riskTone(r.risk.percent)}`}>{r.risk.percent}% chance it returns (from {formatInteger(r.risk.parcels)} similar parcels, by {r.risk.level})</span>
        ) : (
          <span>No risk score: no shipped parcels to learn from</span>
        )}
        {r.outcome && <span>{OUTCOME_LABEL[r.outcome]}{r.calledAt ? ` · ${day(r.calledAt)}` : ""}{r.calledBy ? ` by ${r.calledBy}` : ""}</span>}
        {r.followUpAt && <span className="font-medium text-ink">Call back {day(r.followUpAt)}</span>}
      </p>
      {r.note && <p className="rounded-md bg-wash px-3 py-2 text-sm">{r.note}</p>}
      {tab !== "done" && <CodCallForm orderId={r.id} orderNumber={r.orderNumber} initialNote={r.note} />}
    </li>
  );
}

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
              {t.label} <span className="tabular-nums opacity-70">{formatInteger(board.counts[t.key])}</span>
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
          <ul className="flex flex-col gap-3">
            {board.rows.map((r) => <Row key={r.id} r={r} tab={tab} />)}
          </ul>
        )}
        {board.counts[tab] > board.rows.length && <p className="text-xs text-ink-2">Showing the first {board.rows.length} of {formatInteger(board.counts[tab])}, highest risk first.</p>}
      </div>
    </>
  );
}
