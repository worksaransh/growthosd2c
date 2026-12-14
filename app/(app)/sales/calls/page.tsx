import Link from "next/link";
import { KpiCard } from "@/components/ui/KpiCard";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { CallingHoursNotice } from "@/features/leads/CallingHoursNotice";
import { CallLogForm } from "@/features/leads/CallLogForm";
import { formatDay } from "@/features/imports/format";
import { permissionSet } from "@/lib/access/current-user";
import { canOpen } from "@/lib/access/routes";
import { formatInr, formatInteger, formatPercent } from "@/lib/format";
import { leadBoard, type LeadRow, type LeadTab } from "@/lib/leads/leads";
import { STATUS_LABEL } from "@/lib/leads/status";
import { requireUser } from "@/lib/session";

const TABS: { key: LeadTab; label: string }[] = [
  { key: "todo", label: "To call" },
  { key: "callbacks", label: "Call-backs due" },
  { key: "interested", label: "Interested" },
  { key: "won", label: "Ordered" },
  { key: "closed", label: "Closed" },
];
const DAYS = [14, 30, 60, 120];
const day = (d: Date) => formatDay(d.toISOString().slice(0, 10));
const phoneText = (p: string) => `+91 ${p.slice(0, 5)} ${p.slice(5)}`;

function Lead({ l, tab }: { l: LeadRow; tab: LeadTab }) {
  const name = l.name || "Name not given";
  return (
    <li className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <p className="font-medium">{name}</p>
          {l.phone ? (
            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-sm">
              <a href={`tel:+91${l.phone}`} className="font-medium underline">{phoneText(l.phone)}</a>
              <a href={`https://wa.me/91${l.phone}`} target="_blank" rel="noreferrer" className="text-ink-2 underline">WhatsApp</a>
            </p>
          ) : (
            <p className="mt-0.5 text-sm text-ink-2">{l.email ? `Email only: ${l.email}` : "No phone or email"}</p>
          )}
        </div>
        <div className="text-right text-sm">
          <p className="font-medium">{formatInr(l.value)}{l.carts > 1 ? ` · ${l.carts} carts` : ""}</p>
          <p className="text-xs text-ink-2">Last cart {day(l.lastCartAt)}{l.stage ? ` · left at ${l.stage}` : ""}</p>
        </div>
      </div>
      <p className="text-sm text-ink-2">{l.products.join(", ") || "Product not stated"}</p>
      <p className="flex flex-wrap gap-x-4 text-xs text-ink-2">
        <span>{l.pastOrders > 0 ? `Bought before: ${l.pastOrders} order${l.pastOrders === 1 ? "" : "s"}` : "First-time buyer"}</span>
        <span>{STATUS_LABEL[l.status]}{l.attempts ? ` · ${l.attempts} call${l.attempts === 1 ? "" : "s"}` : ""}</span>
        {l.lastContactedAt && <span>Last called {day(l.lastContactedAt)}{l.assignedTo ? ` by ${l.assignedTo}` : ""}</span>}
        {l.nextFollowUpAt && <span className="font-medium text-ink">Call back {day(l.nextFollowUpAt)}</span>}
      </p>
      {l.note && <p className="rounded-md bg-wash px-3 py-2 text-sm">{l.note}</p>}
      {tab === "won" ? (
        <p className="text-sm font-medium text-good">Ordered {l.orderedAt ? day(l.orderedAt) : ""}{l.orderedValue ? ` · ${formatInr(l.orderedValue)}` : ""}{l.lastContactedAt && l.orderedAt && l.lastContactedAt <= l.orderedAt ? " · after your call" : ""}</p>
      ) : (
        <CallLogForm leadId={l.id} name={name} initialNote={l.note} />
      )}
    </li>
  );
}

export default async function SalesCallsPage(props: PageProps<"/sales/calls">) {
  const user = await requireUser();
  if (!canOpen(permissionSet(user), "/sales/calls")) return <AccessDenied />;
  const sp = await props.searchParams;
  const tab = TABS.find((t) => t.key === sp.tab)?.key ?? "todo";
  const days = DAYS.includes(Number(sp.days)) ? Number(sp.days) : 30;
  const now = new Date();
  const board = await leadBoard(user.businessId, { start: new Date(now.getTime() - days * 86_400_000), end: new Date(now.getTime() + 60_000) }, tab, now);
  const href = (t: LeadTab, d: number) => `/sales/calls?tab=${t}&days=${d}`;
  const rate = board.called ? board.wonAfterCall / board.called : null;

  return (
    <>
      <PageHeader title="Sales calls" description="People who left a cart. Call them, log what happened, and the ones who order drop off the list by themselves." />
      <div className="flex flex-col gap-6">
        <CallingHoursNotice />
        <section aria-label="Calling results" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard label="To call" unit="integer" polarity="neutral" status="actual" value={board.counts.todo + board.counts.callbacks} noComparison />
          <KpiCard label="Called so far" unit="integer" polarity="neutral" status="actual" value={board.called} noComparison />
          <KpiCard label="Ordered after a call" unit="integer" polarity="higher_is_better" status="calculated" value={board.wonAfterCall} noComparison />
          <KpiCard label="Order value from calls" unit="inr" polarity="higher_is_better" status="calculated" value={board.wonValue} noComparison />
        </section>
        {rate !== null && <p className="text-sm text-ink-2">{formatPercent(rate)} of the people called have ordered since. Someone may order on their own after a call, so this is a guide, not proof the call did it.</p>}

        <nav aria-label="Lists" className="flex flex-wrap items-center gap-2">
          {TABS.map((t) => (
            <Link key={t.key} href={href(t.key, days)} aria-current={t.key === tab ? "page" : undefined} className={`rounded-full border px-3 py-1 text-sm ${t.key === tab ? "border-ink bg-ink text-surface" : "border-line text-ink-2"}`}>
              {t.label} <span className="tabular-nums opacity-70">{formatInteger(board.counts[t.key])}</span>
            </Link>
          ))}
          <span className="ml-auto flex items-center gap-1 text-xs text-ink-2">
            Carts from the last
            {DAYS.map((d) => (
              <Link key={d} href={href(tab, d)} aria-current={d === days ? "page" : undefined} className={`rounded px-2 py-0.5 ${d === days ? "bg-wash font-medium text-ink" : "underline"}`}>{d} days</Link>
            ))}
          </span>
        </nav>

        {board.rows.length === 0 ? (
          <Notice tone="info" title="Nobody here">
            {tab === "todo" ? "No one is waiting for a call in this period. Read a newer GoKwik Abandoned Cart report, or widen the days." : "No one in this list for these days."}
          </Notice>
        ) : (
          <ul className="flex flex-col gap-3">
            {board.rows.map((l) => <Lead key={l.id} l={l} tab={tab} />)}
          </ul>
        )}
        {board.counts[tab] > board.rows.length && <p className="text-xs text-ink-2">Showing the first {board.rows.length} of {formatInteger(board.counts[tab])}, largest carts first.</p>}
      </div>
    </>
  );
}
