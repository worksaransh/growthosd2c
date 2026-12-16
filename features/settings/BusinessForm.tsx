"use client";

import { useState, useTransition, type FormEvent } from "react";
import { updateBusinessAction } from "@/app/(app)/settings/actions";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { FIELD } from "@/features/access/ui";
import { MONTH_NAMES } from "@/lib/settings/business-rules";

type Props = {
  initial: { name: string; currency: string; timezone: string; financialYearStart: number };
  timezones: string[];
};

/** The business's name, the time zone that decides where one day ends and the next begins, and the month the financial year starts. */
export function BusinessForm({ initial, timezones }: Props) {
  const [name, setName] = useState(initial.name);
  const [timezone, setTimezone] = useState(initial.timezone);
  const [month, setMonth] = useState(String(initial.financialYearStart));
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const dirty = name !== initial.name || timezone !== initial.timezone || month !== String(initial.financialYearStart);

  function submit(event: FormEvent) {
    event.preventDefault();
    setMessage(null);
    startTransition(async () => {
      const result = await updateBusinessAction({ name, timezone, financialYearStart: month });
      setMessage(result.ok ? { tone: "success", text: result.data.changed ? "Saved. Every screen now uses these." : "Nothing changed." } : { tone: "error", text: result.error });
    });
  }

  return (
    <form onSubmit={submit} aria-label="Business settings" className="flex max-w-2xl flex-col gap-5 rounded-lg border border-line bg-surface p-5">
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Business name
        <input type="text" value={name} onChange={(event) => setName(event.target.value)} className={FIELD} maxLength={80} autoComplete="organization" />
        <span className="text-xs font-normal text-ink-2">Shown in the sidebar and at the top of every export.</span>
      </label>

      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Currency
        <input type="text" value={initial.currency} readOnly aria-readonly className={`${FIELD} cursor-not-allowed bg-wash text-ink-2`} />
        <span className="text-xs font-normal text-ink-2">Everything is worked out in rupees. Changing currency would need exchange rates, which the app doesn&apos;t have.</span>
      </label>

      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Time zone
        <select value={timezone} onChange={(event) => setTimezone(event.target.value)} className={FIELD}>
          {timezones.map((zone) => (
            <option key={zone} value={zone}>
              {zone}
            </option>
          ))}
        </select>
        <span className="text-xs font-normal text-ink-2">
          Decides where one day ends and the next begins: an order at 11:30 pm on the 31st belongs to the 31st in this zone. Changing it moves orders, parcels and payments between days on every screen; nothing imported is altered.
        </span>
      </label>

      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Financial year starts in
        <select value={month} onChange={(event) => setMonth(event.target.value)} className={FIELD}>
          {MONTH_NAMES.map((label, index) => (
            <option key={label} value={String(index + 1)}>
              {label}
            </option>
          ))}
        </select>
        <span className="text-xs font-normal text-ink-2">Year to date and the quarters follow it (April for most Indian businesses).</span>
      </label>

      {message && (
        <Notice tone={message.tone} live>
          {message.text}
        </Notice>
      )}

      <div>
        <Button type="submit" variant="primary" disabled={pending || !dirty || name.trim() === ""}>
          {pending ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}
