"use client";

import { useState, useTransition, type FormEvent } from "react";
import { logOrderCallAction } from "@/app/(app)/sales/cod-confirm/actions";
import { Button } from "@/components/ui/Button";
import { FIELD } from "@/features/access/ui";
import { CONFIRM_OUTCOMES, OUTCOME_LABEL, type ConfirmOutcome } from "@/lib/leads/cod-status";

/** What the buyer said when called to confirm a cash-on-delivery order. Nothing changes in Shopify: this records the answer for whoever ships or cancels. */
export function CodCallForm({ orderId, orderNumber, initialNote }: { orderId: string; orderNumber: string; initialNote: string | null }) {
  const [outcome, setOutcome] = useState<ConfirmOutcome | "">("");
  const [note, setNote] = useState(initialNote ?? "");
  const [on, setOn] = useState("");
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (outcome === "") return setMessage({ tone: "bad", text: "Choose what the buyer said." });
    setMessage(null);
    startTransition(async () => {
      const result = await logOrderCallAction({ orderId, outcome, note, followUpOn: on });
      setMessage(result.ok ? { tone: "good", text: "Saved." } : { tone: "bad", text: result.error });
      if (result.ok) setOutcome("");
    });
  }

  return (
    <form onSubmit={submit} aria-label={`Log the confirmation call for order ${orderNumber}`} className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <select aria-label="What the buyer said" value={outcome} onChange={(e) => setOutcome(e.target.value as ConfirmOutcome | "")} className={`${FIELD} w-52`}>
          <option value="">What did they say?</option>
          {CONFIRM_OUTCOMES.map((o) => (
            <option key={o} value={o}>{OUTCOME_LABEL[o]}</option>
          ))}
        </select>
        <input type="date" aria-label="Call back on" value={on} onChange={(e) => setOn(e.target.value)} className={`${FIELD} w-40`} />
        <input type="text" aria-label="Note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note" maxLength={500} className={`${FIELD} min-w-48 flex-1`} autoComplete="off" />
        <Button type="submit" variant="primary" size="sm" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
      </div>
      {message && <p role="status" className={`text-xs ${message.tone === "good" ? "text-good" : "text-critical"}`}>{message.text}</p>}
    </form>
  );
}
