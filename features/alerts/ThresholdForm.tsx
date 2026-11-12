"use client";

import { CircleCheck, CircleX } from "lucide-react";
import { useState, useTransition, type FormEvent } from "react";
import { removeThresholdAction, setThresholdAction } from "@/app/(app)/alerts/actions";
import { Button } from "@/components/ui/Button";
import { FIELD } from "@/features/access/ui";

type Props = {
  ruleKey: string;
  title: string;
  /** The threshold now, as typed; empty when none is set. */
  initial: string;
  /** What the number is in: shown beside the box. */
  unit: "percent" | "ratio" | "inr" | "days";
  example: string;
};

const UNIT_LABEL = { percent: "%", ratio: "times", inr: "rupees", days: "days" } as const;

/** One alert's threshold: a number, saved or removed. The server decides whether this person may, and what numbers make sense. */
export function ThresholdForm({ ruleKey, title, initial, unit, example }: Props) {
  const [value, setValue] = useState(initial);
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const dirty = value.trim() !== initial;

  function submit(event: FormEvent) {
    event.preventDefault();
    setMessage(null);
    startTransition(async () => {
      const result = await setThresholdAction({ key: ruleKey, value });
      setMessage(result.ok ? { tone: "good", text: result.data.changed ? "Saved, and checked." : "Nothing changed." } : { tone: "bad", text: result.error });
    });
  }

  function remove() {
    setMessage(null);
    startTransition(async () => {
      const result = await removeThresholdAction({ key: ruleKey });
      if (result.ok) setValue("");
      setMessage(result.ok ? { tone: "good", text: "Removed." } : { tone: "bad", text: result.error });
    });
  }

  return (
    <form onSubmit={submit} aria-label={`Threshold for ${title}`} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm">
          <span className="sr-only">{title}</span>
          <input
            type="text"
            inputMode="decimal"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder={`e.g. ${example}`}
            className={`${FIELD} w-32`}
            maxLength={12}
            autoComplete="off"
          />
          <span className="text-xs text-ink-2">{UNIT_LABEL[unit]}</span>
        </label>
        <Button type="submit" variant="primary" size="sm" disabled={pending || !dirty || value.trim() === ""}>
          {pending ? "Saving…" : initial === "" ? "Set alert" : "Save"}
        </Button>
        {initial !== "" && (
          <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={remove}>
            Remove
          </Button>
        )}
      </div>
      {message && (
        <p role={message.tone === "bad" ? "alert" : "status"} className="flex items-center gap-1.5 text-xs text-ink-2">
          {message.tone === "bad" ? <CircleX size={14} aria-hidden className="shrink-0 text-critical" /> : <CircleCheck size={14} aria-hidden className="shrink-0 text-good" />}
          {message.text}
        </p>
      )}
    </form>
  );
}
