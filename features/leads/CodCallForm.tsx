"use client";

import { useEffect, useId, useState, useTransition, type FormEvent } from "react";
import { logOrderCallAction } from "@/app/(app)/sales/cod-confirm/actions";
import { Button } from "@/components/ui/Button";
import { FIELD } from "@/features/access/ui";
import { OUTCOME_LABEL, type ConfirmOutcome } from "@/lib/leads/cod-status";

// The most common answers first. Keys 1 to 6 pick one while no text field has focus.
const CHIPS: readonly ConfirmOutcome[] = ["confirmed", "prepaid_agreed", "no_answer", "callback", "wants_cancel", "wrong_number"];

/** What the buyer said when called to confirm a cash-on-delivery order. Nothing changes in Shopify: this records the answer for whoever ships or cancels. */
export function CodCallForm({ orderId, orderNumber, initialNote, onSaved }: { orderId: string; orderNumber: string; initialNote: string | null; /** Called once the answer is saved, e.g. to open the next order. */ onSaved?: () => void }) {
  const [outcome, setOutcome] = useState<ConfirmOutcome | "">("");
  const [note, setNote] = useState(initialNote ?? "");
  const [on, setOn] = useState("");
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const groupId = useId();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (outcome === "") return setMessage({ tone: "bad", text: "Choose what the buyer said." });
    if (outcome === "callback" && on === "") return setMessage({ tone: "bad", text: "Say which day to call back." });
    setMessage(null);
    startTransition(async () => {
      const result = await logOrderCallAction({ orderId, outcome, note, followUpOn: outcome === "callback" ? on : "" });
      setMessage(result.ok ? { tone: "good", text: "Saved." } : { tone: "bad", text: result.error });
      if (result.ok) {
        setOutcome("");
        setOn("");
        onSaved?.();
      }
    });
  }

  // Keys 1 to 6 pick an answer for the open order, wherever the focus is, except while typing in a field.
  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      const target = event.target as HTMLElement;
      if (["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName) || target.isContentEditable || event.ctrlKey || event.metaKey || event.altKey) return;
      const picked = CHIPS[Number(event.key) - 1];
      if (picked) setOutcome(picked);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <form onSubmit={submit} aria-label={`Log the confirmation call for order ${orderNumber}`} className="flex flex-col gap-2">
      <div role="radiogroup" aria-label="What the buyer said" aria-describedby={`${groupId}-hint`} className="flex flex-wrap gap-1.5">
        {CHIPS.map((chip, index) => {
          const selected = outcome === chip;
          return (
            <button
              key={chip}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => setOutcome(selected ? "" : chip)}
              className={`rounded-full border px-3 py-1 text-sm transition-colors ${selected ? "border-accent bg-wash font-semibold text-accent" : "border-line text-ink-2 hover:bg-wash hover:text-ink"}`}
            >
              <span aria-hidden className="mr-1 text-xs text-muted">{index + 1}</span>
              {OUTCOME_LABEL[chip]}
            </button>
          );
        })}
      </div>
      <p id={`${groupId}-hint`} className="sr-only">Press 1 to 6 to choose an answer.</p>
      {outcome !== "" && (
        <div className="flex flex-wrap gap-2">
          {outcome === "callback" && <input type="date" aria-label="Call back on" required value={on} onChange={(e) => setOn(e.target.value)} className={`${FIELD} w-40`} />}
          <input type="text" aria-label="Note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" maxLength={500} className={`${FIELD} min-w-48 flex-1`} autoComplete="off" />
          <Button type="submit" variant="primary" size="sm" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
        </div>
      )}
      {message && <p role="status" className={`text-xs ${message.tone === "good" ? "text-good" : "text-critical"}`}>{message.text}</p>}
    </form>
  );
}
