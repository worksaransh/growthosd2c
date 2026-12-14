"use client";

import { useState, useTransition } from "react";
import { assignLeadAction, autoAssignAction } from "@/app/(app)/sales/calls/actions";
import { Button } from "@/components/ui/Button";
import { FIELD } from "@/features/access/ui";

/** One lead's owner. Only shown to people who manage the team; the server checks it again. */
export function AssignSelect({ leadId, current, callers }: { leadId: string; current: string | null; callers: { id: string; name: string }[] }) {
  const [value, setValue] = useState(current ?? "");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <span className="inline-flex items-center gap-2">
      <select aria-label="Assigned to" value={value} disabled={pending} className={`${FIELD} h-7 w-40 text-xs`} onChange={(e) => {
        const next = e.target.value;
        setValue(next);
        startTransition(async () => {
          const r = await assignLeadAction({ leadIds: [leadId], userId: next === "" ? null : next });
          setMessage(r.ok ? "Saved" : r.error);
        });
      }}>
        <option value="">Not assigned</option>
        {callers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      {message && <span role="status" className="text-xs text-ink-2">{message}</span>}
    </span>
  );
}

/** Deals every unassigned lead still to call out among the chosen callers, biggest carts first. */
export function AutoAssign({ callers, days }: { callers: { id: string; name: string }[]; days: number }) {
  const [chosen, setChosen] = useState<string[]>(callers.map((c) => c.id));
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  if (callers.length === 0) return <p className="text-sm text-ink-2">Give someone the Sales role (Settings, Users) to hand out leads.</p>;
  return (
    <details className="rounded-lg border border-line bg-surface p-4">
      <summary className="cursor-pointer text-sm font-medium">Hand out unassigned leads</summary>
      <div className="mt-3 flex flex-col gap-3">
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          {callers.map((c) => (
            <label key={c.id} className="inline-flex items-center gap-2 text-sm">
              <input type="checkbox" checked={chosen.includes(c.id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, c.id] : chosen.filter((x) => x !== c.id))} />
              {c.name}
            </label>
          ))}
        </div>
        <p className="text-xs text-ink-2">Every unassigned lead still to call from the last {days} days is dealt out one by one, biggest carts first, so each person gets a fair mix. People already assigned keep theirs.</p>
        <div className="flex items-center gap-3">
          <Button size="sm" variant="primary" disabled={pending || chosen.length === 0} onClick={() => startTransition(async () => {
            const r = await autoAssignAction({ userIds: chosen, days });
            setMessage(r.ok ? `Handed out ${r.data.count} leads.` : r.error);
          })}>{pending ? "Working…" : "Hand out"}</Button>
          {message && <p role="status" className="text-xs text-ink-2">{message}</p>}
        </div>
      </div>
    </details>
  );
}
