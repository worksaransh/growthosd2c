"use client";

import { useState, useTransition } from "react";
import { deleteScheduleAction, sendNowAction, toggleScheduleAction } from "@/app/(app)/reports/actions";
import { Button } from "@/components/ui/Button";

export type ScheduleView = { id: string; title: string; when: string; recipients: string[]; isActive: boolean; owner: string; lastLine: string | null; canChange: boolean };

export function ScheduleRow({ s }: { s: ScheduleView }) {
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const go = (work: () => Promise<{ ok: boolean; error?: string; data?: unknown }>, done?: (data: unknown) => string) =>
    startTransition(async () => {
      const r = await work();
      setMessage(r.ok ? (done ? done(r.data) : null) : (r.error ?? "Failed"));
    });
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-medium">{s.title}{!s.isActive && <span className="ml-2 text-xs text-muted">(paused)</span>}</p>
          <p className="text-sm text-ink-2">{s.when} · to {s.recipients.join(", ")} · set up by {s.owner}</p>
          {s.lastLine && <p className="text-xs text-ink-2">{s.lastLine}</p>}
        </div>
        {s.canChange && (
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => go(() => sendNowAction(s.id), (d) => (d as { note: string }).note)}>Send now</Button>
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => go(() => toggleScheduleAction(s.id, !s.isActive))}>{s.isActive ? "Pause" : "Resume"}</Button>
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => { if (window.confirm("Stop and delete this schedule?")) go(() => deleteScheduleAction(s.id)); }}>Delete</Button>
          </div>
        )}
      </div>
      {message && <p role="status" className="text-xs text-ink-2">{message}</p>}
    </li>
  );
}
