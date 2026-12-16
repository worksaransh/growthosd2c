"use client";

import { Check, Copy, Plus, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { Notice } from "@/components/ui/Notice";
import {
  clearWebhookEventsAction,
  createWebhookEndpointsAction,
  deleteWebhookEndpointAction,
  rotateWebhookEndpointAction,
  setWebhookActiveAction,
} from "@/app/(app)/settings/actions";
import type { EndpointRow, EventRow, WebhookSource } from "@/lib/webhooks/service";

const SHOW_CHARS = 20_000;
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "never");

type Draft = { key: number; source: WebhookSource; name: string };
type Fresh = { id: string; name: string; source: WebhookSource; token: string };

export function WebhooksPanel({
  endpoints,
  events,
  publicBase,
  keepDays,
  sources,
}: {
  endpoints: EndpointRow[];
  events: EventRow[];
  publicBase: string | null;
  keepDays: number;
  sources: Record<WebhookSource, string>;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fresh, setFresh] = useState<Fresh[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([{ key: 1, source: "prozo", name: "" }]);
  const [nextKey, setNextKey] = useState(2);

  const address = (source: string, token: string) => `${publicBase ?? "https://YOUR-PUBLIC-ADDRESS"}/api/webhooks/${source}/${token}`;
  const shownFresh = fresh.filter((f) => endpoints.some((e) => e.id === f.id));
  const kinds = Object.keys(sources) as WebhookSource[];

  const copy = (id: string, text: string) =>
    navigator.clipboard.writeText(text).then(() => setCopied(id), () => setError("Couldn't copy. Select the address and copy it by hand."));

  const update = (key: number, patch: Partial<Draft>) => setDrafts((d) => d.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const addRow = () => {
    setDrafts((d) => [...d, { key: nextKey, source: d[d.length - 1]?.source ?? "prozo", name: "" }]);
    setNextKey((k) => k + 1);
  };

  function generate() {
    setError(null);
    setCopied(null);
    start(async () => {
      const result = await createWebhookEndpointsAction(drafts.map((d) => ({ source: d.source, name: d.name })));
      if (!result.ok) return setError(result.error);
      setFresh((f) => [...result.data.made, ...f]);
      setDrafts([{ key: nextKey, source: drafts[0]?.source ?? "prozo", name: "" }]);
      setNextKey((k) => k + 1);
    });
  }

  const act = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (!r.ok) setError(r.error ?? "That didn't work.");
    });

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      {!publicBase && (
        <Notice tone="warning" title="This app has no public address yet">
          Outside services can only call an address on the internet, and this app runs on this computer. Set <code>PUBLIC_BASE_URL</code> in <code>.env</code> to the address of a tunnel or host that points at this app, restart, and
          the addresses below fill in. Expose only the path <code>/api/webhooks/</code> through it, not the whole app.
        </Notice>
      )}
      {error && <Notice tone="error" title="That didn't work">{error}</Notice>}

      <section className="rounded-lg border border-line bg-surface p-5" aria-labelledby="gen-title">
        <h2 id="gen-title" className="text-sm font-semibold">Make webhook addresses</h2>
        <p className="mt-1 text-sm text-ink-2">
          Add a row for each address you need (up to 10 at once), name it, pick who will call it, then make them all together. Each address has its own secret and can be paused,
          renewed or deleted by itself. Every call is stored exactly as it arrives so a real one can be read before any figure is built on it. Proship and Prozo tracking events also update their parcel.
        </p>
        <ul className="mt-3 flex flex-col gap-2">
          {drafts.map((d) => (
            <li key={d.key} className="flex flex-wrap items-center gap-2">
              <select aria-label="Platform" value={d.source} onChange={(e) => update(d.key, { source: e.target.value as WebhookSource })} className="rounded-md border border-line-strong bg-page px-2 py-1.5 text-sm">
                {kinds.map((k) => <option key={k} value={k}>{sources[k]}</option>)}
              </select>
              <input aria-label="Name" value={d.name} maxLength={60} onChange={(e) => update(d.key, { name: e.target.value })} placeholder={`Name, e.g. ${sources[d.source]} for Brand A`} className="min-w-56 flex-1 rounded-md border border-line-strong bg-page px-2 py-1.5 text-sm" />
              {drafts.length > 1 && (
                <button type="button" aria-label="Remove this row" onClick={() => setDrafts((all) => all.filter((x) => x.key !== d.key))} className="rounded-md border border-line-strong p-1.5"><Trash2 size={14} aria-hidden /></button>
              )}
            </li>
          ))}
        </ul>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={drafts.length >= 10} onClick={addRow} className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong px-3 py-1.5 text-sm disabled:opacity-50"><Plus size={14} aria-hidden /> Add another</button>
          <button type="button" disabled={pending} onClick={generate} className="rounded-lg bg-ink px-3 py-1.5 text-sm font-medium text-page disabled:opacity-50">
            Make {drafts.length === 1 ? "the address" : `${drafts.length} addresses`}
          </button>
        </div>
      </section>

      {shownFresh.length > 0 && (
        <section aria-labelledby="fresh-title" className="rounded-lg border border-line-strong bg-page p-4">
          <h2 id="fresh-title" className="text-sm font-semibold">New addresses</h2>
          <p className="mt-1 text-xs text-muted">Copy them now. Each is shown only once; if you lose one, renew it below (the old one then stops working).</p>
          <ul className="mt-3 flex flex-col gap-3">
            {shownFresh.map((f) => (
              <li key={f.id}>
                <p className="text-xs font-medium">{f.name} <span className="text-muted">· {sources[f.source]}</span></p>
                <p className="mt-1 break-all font-mono text-sm">{address(f.source, f.token)}</p>
                <button type="button" className="mt-1.5 inline-flex items-center gap-1.5 rounded-md border border-line-strong px-2.5 py-1 text-xs" onClick={() => copy(f.id, address(f.source, f.token))}>
                  {copied === f.id ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />} {copied === f.id ? "Copied" : "Copy address"}
                </button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setFresh([])} className="mt-3 text-xs underline">I have copied them, hide</button>
        </section>
      )}

      <section aria-labelledby="list-title">
        <h2 id="list-title" className="mb-3 text-xs font-medium uppercase tracking-wide text-muted">Your addresses ({endpoints.length})</h2>
        {endpoints.length === 0 ? (
          <Notice tone="info" title="No addresses yet">Make one above.</Notice>
        ) : (
          <ul className="flex flex-col gap-2">
            {endpoints.map((e) => (
              <li key={e.id} className="rounded-lg border border-line bg-surface px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium">{e.name} <span className="font-normal text-muted">· {e.label}</span></p>
                    <p className="text-xs text-muted">
                      Ends in <code>…{e.hint}</code> · {e.active ? "listening" : "paused"} · last call {when(e.lastReceivedAt)} · {e.eventsKept} kept · {e.applied ? "updates parcels" : "stored only"}
                    </p>
                  </div>
                  <div className="flex gap-2 text-xs">
                    <button type="button" disabled={pending} onClick={() => act(() => setWebhookActiveAction(e.id, !e.active))} className="rounded-md border border-line-strong px-2.5 py-1 disabled:opacity-50">{e.active ? "Pause" : "Resume"}</button>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => {
                        if (!window.confirm("Make a new secret for this address? The old address stops working at once.")) return;
                        start(async () => {
                          setError(null);
                          const r = await rotateWebhookEndpointAction(e.id);
                          if (r.ok) setFresh((f) => [{ id: e.id, name: e.name, source: e.source, token: r.data.token }, ...f.filter((x) => x.id !== e.id)]);
                          else setError(r.error);
                        });
                      }}
                      className="rounded-md border border-line-strong px-2.5 py-1 disabled:opacity-50"
                    >
                      Renew
                    </button>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => { if (window.confirm(`Delete "${e.name}" and the ${e.eventsKept} calls it received? This can't be undone.`)) act(() => deleteWebhookEndpointAction(e.id)); }}
                      className="rounded-md border border-line-strong px-2.5 py-1 disabled:opacity-50"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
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
                    <span className="font-medium">{when(e.receivedAt)}</span> <span className="text-muted">· {e.endpointName} · {e.bodySize.toLocaleString("en-IN")} bytes · {e.contentType ?? "no content type"}</span>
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
