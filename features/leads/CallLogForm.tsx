"use client";

import { useState, useTransition, type FormEvent } from "react";
import { logCallAction } from "@/app/(app)/sales/calls/actions";
import { Button } from "@/components/ui/Button";
import { FIELD } from "@/features/access/ui";
import { STATUSES, STATUS_LABEL, type LeadStatus } from "@/lib/leads/status";

/** What happened on the call: one choice, an optional note, and a date when it needs another call. The server decides whether it is allowed. */
export function CallLogForm({ leadId, name, initialNote }: { leadId: string; name: string; initialNote: string | null }) {
  const [status, setStatus] = useState<LeadStatus | "">("");
  const [note, setNote] = useState(initialNote ?? "");
  const [on, setOn] = useState("");
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (status === "") return setMessage({ tone: "bad", text: "Choose what happened on the call." });
    setMessage(null);
    startTransition(async () => {
      const result = await logCallAction({ leadId, status, note, followUpOn: on });
      setMessage(result.ok ? { tone: "good", text: "Saved." } : { tone: "bad", text: result.error });
      if (result.ok) setStatus("");
    });
  }

  return (
    <form onSubmit={submit} aria-label={`Log a call with ${name}`} className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <select aria-label="What happened" value={status} onChange={(e) => setStatus(e.target.value as LeadStatus | "")} className={`${FIELD} w-44`}>
          <option value="">What happened?</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{STATUS_LABEL[s]}</option>
          ))}
        </select>
        <input type="date" aria-label="Call back on" value={on} onChange={(e) => setOn(e.target.value)} className={`${FIELD} w-40`} />
        <input type="text" aria-label="Note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (what they said)" maxLength={500} className={`${FIELD} min-w-48 flex-1`} autoComplete="off" />
        <Button type="submit" variant="primary" size="sm" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
      </div>
      {message && <p role="status" className={`text-xs ${message.tone === "good" ? "text-good" : "text-critical"}`}>{message.text}</p>}
    </form>
  );
}
