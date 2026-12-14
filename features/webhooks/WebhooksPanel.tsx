"use client";

import { Check, Copy } from "lucide-react";
import { useState, useTransition } from "react";
import { Notice } from "@/components/ui/Notice";
import { clearWebhookEventsAction, createWebhookEndpointAction, setWebhookActiveAction } from "@/app/(app)/settings/actions";
import type { EndpointRow, EventRow } from "@/lib/webhooks/service";

const SHOW_CHARS = 20_000;
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "never");

export function WebhooksPanel({ endpoints, events, publicBase, keepDays }: { endpoints: EndpointRow[]; events: EventRow[]; publicBase: string | null; keepDays: number }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const prozo = endpoints.find((e) => e.source === "prozo");

  const address = (token: string) => `${publicBase ?? "https://YOUR-PUBLIC-ADDRESS"}/api/webhooks/prozo/${token}`;

  function make() {
    setError(null);
    setCopied(false);
    start(async () => {
      const result = await createWebhookEndpointAction("prozo");
      if (result.ok) setFresh(result.data.token);
      else setError(result.error);
    });
  }

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      {!publicBase && (
        <Notice tone="warning" title="This app has no public address yet">
          Prozo can only call an address on the internet, and this app runs on this computer. Set <code>PUBLIC_BASE_URL</code> in <code>.env</code> to the address of a tunnel or host that points at this app, restart the app, and
          the address below fills in. Expose only the path <code>/api/webhooks/</code> through it, not the whole app.
        </Notice>
      )}
      {error && <Notice tone="error" title="That didn't work">{error}</Notice>}

      <section className="rounded-lg border border-line bg-surface p-5" aria-labelledby="prozo-title">
        <h2 id="prozo-title" className="text-sm font-semibold">Prozo and Proship</h2>
        <p className="mt-1 text-sm text-ink-2">
          Paste the address below into the &quot;Webhook URL&quot; box in Prozo or Proship, and choose the events you want. Each call is stored exactly as it arrives so we can see a real one before any figure is built on it.
          Proship tracking events also update their parcel (status, pickup, delivery, failed deliveries and returns), so the shipping screens move without a file import.
        </p>
        {prozo ? (
          <p className="mt-3 text-sm">
            Address ends in <code>…{prozo.hint}</code> · {prozo.active ? "listening" : "paused"} · last call {when(prozo.lastReceivedAt)} · {prozo.eventsKept} kept
          </p>
        ) : (
          <p className="mt-3 text-sm text-ink-2">No address made yet.</p>
        )}
        {fresh && (
          <div className="mt-3 rounded-lg border border-line-strong bg-page p-3">
            <p className="text-xs text-muted">Copy it now. It is shown only this once; if you lose it, make a new one (the old one then stops working).</p>
            <p className="mt-2 break-all font-mono text-sm">{address(fresh)}</p>
            <button
              type="button"
              className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-line-strong px-2.5 py-1 text-xs"
              onClick={() => navigator.clipboard.writeText(address(fresh)).then(() => setCopied(true), () => setError("Couldn't copy. Select the address and copy it by hand."))}
            >
              {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />} {copied ? "Copied" : "Copy address"}
            </button>
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" disabled={pending} onClick={make} className="rounded-lg bg-ink px-3 py-1.5 text-sm font-medium text-page disabled:opacity-50">
            {prozo ? "Make a new address" : "Make the address"}
          </button>
          {prozo && (
            <button type="button" disabled={pending} onClick={() => start(async () => { const r = await setWebhookActiveAction("prozo", !prozo.active); if (!r.ok) setError(r.error); })} className="rounded-lg border border-line-strong px-3 py-1.5 text-sm disabled:opacity-50">
              {prozo.active ? "Pause" : "Resume"}
            </button>
          )}
        </div>
      </section>

      <section aria-labelledby="events-title">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id="events-title" className="text-xs font-medium uppercase tracking-wide text-muted">Calls received (newest 20, kept {keepDays} days)</h2>
          {events.length > 0 && (
            <button type="button" disabled={pending} onClick={() => { if (window.confirm("Remove every stored call? This can't be undone.")) start(async () => { const r = await clearWebhookEventsAction(); if (!r.ok) setError(r.error); }); }} className="text-xs underline disabled:opacity-50">
              Remove all
            </button>
          )}
        </div>
        {events.length === 0 ? (
          <Notice tone="info" title="Nothing received yet">When Prozo or Proship sends an event, it appears here within a moment. A call can hold a buyer&apos;s name or phone, so only people who manage accounts can see this page.</Notice>
        ) : (
          <ul className="flex flex-col gap-2">
            {events.map((e) => (
              <li key={e.id} className="rounded-lg border border-line bg-surface">
                <details>
                  <summary className="cursor-pointer px-4 py-2.5 text-sm">
                    <span className="font-medium">{when(e.receivedAt)}</span> <span className="text-muted">· {e.bodySize.toLocaleString("en-IN")} bytes · {e.contentType ?? "no content type"}</span>
                  </summary>
                  <div className="border-t border-line px-4 py-3 text-xs">
                    <p className="text-muted">Sent by {e.userAgent ?? "unknown"}. Headers present: {e.headerNames.join(", ") || "none"} (values are not kept).</p>
                    <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-all rounded-md bg-page p-3">{e.body.length > SHOW_CHARS ? `${e.body.slice(0, SHOW_CHARS)}\n… (${(e.body.length - SHOW_CHARS).toLocaleString("en-IN")} more characters not shown)` : e.body || "(empty)"}</pre>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
