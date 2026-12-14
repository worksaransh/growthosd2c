"use client";

import { useState, useTransition, type FormEvent } from "react";
import { createScheduleAction } from "@/app/(app)/reports/actions";
import { Button } from "@/components/ui/Button";
import { FIELD } from "@/features/access/ui";
import { FREQUENCIES, FREQUENCY_LABEL, type Frequency } from "@/lib/reports/schedule";

type Props = { reports: { id: string; title: string }[]; people: { email: string; name: string | null }[]; timeZone: string };

/** Pick a report, how often, the hour and who gets it. The server checks all of it again. */
export function ScheduleForm({ reports, people, timeZone }: Props) {
  const [reportId, setReportId] = useState(reports[0]?.id ?? "");
  const [frequency, setFrequency] = useState<Frequency>("weekly");
  const [hour, setHour] = useState(8);
  const [chosen, setChosen] = useState<string[]>([]);
  const [message, setMessage] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent) {
    event.preventDefault();
    setMessage(null);
    startTransition(async () => {
      const result = await createScheduleAction({ reportId, frequency, sendHour: hour, recipients: chosen });
      setMessage(result.ok ? { tone: "good", text: "Scheduled. The first email goes at the next send time." } : { tone: "bad", text: result.error });
      if (result.ok) setChosen([]);
    });
  }

  return (
    <form onSubmit={submit} aria-label="Email a report on a schedule" className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="flex flex-col gap-1 text-sm">Report
          <select value={reportId} onChange={(e) => setReportId(e.target.value)} className={FIELD}>
            {reports.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">How often
          <select value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)} className={FIELD}>
            {FREQUENCIES.map((f) => <option key={f} value={f}>{FREQUENCY_LABEL[f]}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">Send from ({timeZone})
          <select value={hour} onChange={(e) => setHour(Number(e.target.value))} className={FIELD}>
            {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
          </select>
        </label>
      </div>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-sm">Send to</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          {people.map((p) => (
            <label key={p.email} className="inline-flex items-center gap-2 text-sm">
              <input type="checkbox" checked={chosen.includes(p.email)} onChange={(e) => setChosen(e.target.checked ? [...chosen, p.email] : chosen.filter((x) => x !== p.email))} />
              {p.name ? `${p.name} (${p.email})` : p.email}
            </label>
          ))}
        </div>
        <p className="text-xs text-ink-2">Only people with an account in this brand. They get everything your role can see in the workbook.</p>
      </fieldset>
      <div className="flex items-center gap-3">
        <Button type="submit" variant="primary" size="sm" disabled={pending || reports.length === 0}>{pending ? "Saving…" : "Schedule"}</Button>
        {message && <p role="status" className={`text-xs ${message.tone === "good" ? "text-good" : "text-critical"}`}>{message.text}</p>}
      </div>
    </form>
  );
}
