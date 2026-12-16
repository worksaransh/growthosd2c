"use client";

import { SourceLogo } from "@/components/brand/SourceLogo";
import { CircleAlert, CircleCheck, CircleDashed, KeyRound, LoaderCircle, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { removeConnectionAction, saveConnectionAction, setScheduleAction, syncAllAction, syncNowAction, testConnectionAction } from "@/app/(app)/settings/actions";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { CHECKBOX, FIELD } from "@/features/access/ui";
import { formatWhen } from "@/features/imports/format";
import { CONNECTION_SOURCES, DEFAULT_INTERVAL_MINUTES, INTERVAL_CHOICES, SPECS, intervalLabel, type ConnectionSource, type SourceSpec } from "@/lib/connections/catalog";
import type { ConnectionRow, SyncRunRow } from "@/lib/connections/service";

type Props = { connections: ConnectionRow[]; timezone: string; brandName: string };

// The names a connector gives its reports (see SyncJob.report).
const REPORT_LABEL: Record<string, string> = { orders: "Orders", products: "Product costs", inventory: "Stock", campaigns: "Campaigns", connection: "Connection" };
const RUN_LABEL: Record<string, string> = { running: "Reading…", ok: "Imported", nothing_new: "Nothing new", failed: "Failed" };

type Feedback = { tone: "success" | "error"; text: string };

/** Everything on the Connections screen: one card per platform, each with its saved keys, how they are doing, and a form to add or replace a key. */
export function ConnectionsPanel({ connections, timezone, brandName }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [notice, setNotice] = useState<Feedback | null>(null);
  const busyNow = connections.some((row) => row.running || row.syncRequested);

  // While something is being read, look again every few seconds so the screen shows it finishing.
  useEffect(() => {
    if (!busyNow) return;
    const timer = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(timer);
  }, [busyNow, router]);

  const canSyncSome = connections.some((row) => row.syncs);

  function syncAll() {
    setNotice(null);
    startTransition(async () => {
      const result = await syncAllAction();
      setNotice(result.ok ? { tone: "success", text: result.data.queued > 0 ? `Asked for ${result.data.queued} connection${result.data.queued === 1 ? "" : "s"} to be read. The background importer starts within a minute.` : "Nothing to read: everything is already being read or has no key saved." } : { tone: "error", text: result.error });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <Notice title={`Keys for ${brandName} only`}>
        A key is checked with the platform first, then sealed in this app and never shown again (only its last four characters). Use read-only keys. Everything read goes through the same checks, history and undo as a file you import, and a key of one brand is never used for another.
      </Notice>

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" onClick={syncAll} disabled={pending || !canSyncSome}>
          <RefreshCw size={16} aria-hidden className={pending ? "animate-spin" : ""} />
          Read everything now
        </Button>
        {busyNow && (
          <span className="inline-flex items-center gap-1.5 text-sm text-ink-2" role="status">
            <LoaderCircle size={14} aria-hidden className="animate-spin" />
            Reading in the background…
          </span>
        )}
      </div>
      {notice && (
        <Notice tone={notice.tone} live>
          {notice.text}
        </Notice>
      )}

      <ul className="grid gap-4 xl:grid-cols-2">
        {CONNECTION_SOURCES.map((source) => (
          <SourceCard key={source} spec={SPECS[source]} rows={connections.filter((row) => row.source === source)} timezone={timezone} />
        ))}
      </ul>
    </div>
  );
}

function SourceCard({ spec, rows, timezone }: { spec: SourceSpec; rows: ConnectionRow[]; timezone: string }) {
  const [adding, setAdding] = useState<{ account: string } | null>(null);
  const syncs = rows[0]?.syncs ?? spec.syncs;

  return (
    <li className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-4" aria-label={spec.label}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-3">
          <SourceLogo source={spec.label} size={40} />
          <div className="min-w-0">
            <h2 className="text-base font-semibold">{spec.label}</h2>
            <p className="text-sm text-ink-2">Reads: {spec.reads.join("; ")}</p>
          </div>
        </div>
        <span className="inline-flex items-center rounded-full border border-line px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-ink-2">{syncs ? "Read automatically" : "Keys saved, not read yet"}</span>
      </div>

      {spec.caution && <p className="text-sm text-ink-2">{spec.caution}</p>}

      <details className="rounded-md border border-line px-3 py-2 text-sm">
        <summary className="cursor-pointer font-medium">How to get the key</summary>
        <ol className="mt-2 flex list-decimal flex-col gap-1.5 pl-5 text-ink-2">
          {spec.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </details>

      {rows.length > 0 && (
        <ul className="flex flex-col gap-3">
          {rows.map((row) => (
            <ConnectionItem key={row.id} row={row} spec={spec} timezone={timezone} onReplace={() => setAdding({ account: row.accountRef })} />
          ))}
        </ul>
      )}

      {adding ? (
        <KeyForm key={adding.account} spec={spec} account={adding.account} onDone={() => setAdding(null)} onCancel={() => setAdding(null)} />
      ) : (
        <div>
          <Button size="sm" onClick={() => setAdding({ account: "" })}>
            <Plus size={14} aria-hidden />
            {rows.length === 0 ? "Add key" : `Add another ${spec.accountLabel.toLowerCase()}`}
          </Button>
        </div>
      )}
    </li>
  );
}

function StatusPill({ row }: { row: ConnectionRow }) {
  if (row.running) return <Pill icon={<LoaderCircle size={12} aria-hidden className="animate-spin" />} text="Reading now" />;
  if (row.syncRequested) return <Pill icon={<CircleDashed size={12} aria-hidden />} text="Waiting for the importer" />;
  if (!row.syncs) return <Pill icon={<KeyRound size={12} aria-hidden />} text="Key saved" />;
  if (row.status === "ok") return <Pill icon={<CircleCheck size={12} aria-hidden className="text-good" />} text="Working" />;
  if (row.status === "failing") return <Pill icon={<CircleAlert size={12} aria-hidden className="text-critical" />} text="Needs a look" />;
  return <Pill icon={<CircleDashed size={12} aria-hidden />} text="Not read yet" />;
}

const Pill = ({ icon, text }: { icon: ReactNode; text: string }) => (
  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-ink-2">
    {icon}
    {text}
  </span>
);

function ConnectionItem({ row, spec, timezone, onReplace }: { row: ConnectionRow; spec: SourceSpec; timezone: string; onReplace: () => void }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [auto, setAuto] = useState(row.autoSync);
  const [interval, setInterval_] = useState(row.intervalMinutes);
  const changed = auto !== row.autoSync || interval !== row.intervalMinutes;

  function act(work: () => Promise<Feedback | null>) {
    setFeedback(null);
    startTransition(async () => {
      setFeedback(await work());
      router.refresh();
    });
  }

  return (
    <li className="flex flex-col gap-3 rounded-md border border-line p-3" aria-label={`${spec.label} ${row.accountRef}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{row.accountRef}</p>
          <p className="text-xs text-muted">{row.keyHint ? `Key ends ${row.keyHint}` : "Key saved"}</p>
        </div>
        <StatusPill row={row} />
      </div>

      <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[8rem_1fr]">
        <dt className="text-ink-2">Last read</dt>
        <dd>{row.lastSyncAt ? formatWhen(row.lastSyncAt, timezone) : <span className="text-muted">Never</span>}</dd>
        {row.syncs && (
          <>
            <dt className="text-ink-2">Next read</dt>
            <dd>{row.nextRun}</dd>
          </>
        )}
        {row.lastError && (
          <>
            <dt className="text-ink-2">Problem</dt>
            <dd role="alert">{row.lastError}</dd>
          </>
        )}
      </dl>

      {row.syncs && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" className={CHECKBOX} checked={auto} onChange={(event) => setAuto(event.target.checked)} />
            Read automatically
          </label>
          <label className="inline-flex items-center gap-2">
            <span className="sr-only">How often</span>
            <select value={interval} disabled={!auto} onChange={(event) => setInterval_(Number(event.target.value))} className={`${FIELD} w-auto`} aria-label="How often">
              {INTERVAL_CHOICES.map((minutes) => (
                <option key={minutes} value={minutes}>
                  {intervalLabel(minutes)}
                </option>
              ))}
            </select>
          </label>
          {changed && (
            <Button
              size="sm"
              variant="primary"
              disabled={pending}
              onClick={() => act(async () => {
                const result = await setScheduleAction(row.id, { autoSync: auto, intervalMinutes: interval });
                return result.ok ? { tone: "success", text: "Saved." } : { tone: "error", text: result.error };
              })}
            >
              Save
            </Button>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {row.syncs && (
          <Button
            size="sm"
            variant="primary"
            disabled={pending || row.running || row.syncRequested}
            onClick={() => act(async () => {
              const result = await syncNowAction(row.id);
              if (!result.ok) return { tone: "error", text: result.error };
              return { tone: "success", text: result.data.queued ? "Asked. The background importer starts within a minute." : "It is already being read or has been asked for." };
            })}
          >
            <RefreshCw size={14} aria-hidden />
            Read now
          </Button>
        )}
        <Button
          size="sm"
          disabled={pending}
          onClick={() => act(async () => {
            const result = await testConnectionAction(row.id);
            if (!result.ok) return { tone: "error", text: result.error };
            return { tone: result.data.ok ? "success" : "error", text: result.data.message };
          })}
        >
          <KeyRound size={14} aria-hidden />
          Test key
        </Button>
        <Button size="sm" onClick={onReplace} disabled={pending}>
          Replace key
        </Button>
        {confirmRemove ? (
          <span className="inline-flex flex-wrap items-center gap-2 text-sm">
            Delete this key? What was already imported stays.
            <Button
              size="sm"
              variant="danger"
              disabled={pending}
              onClick={() => act(async () => {
                const result = await removeConnectionAction(row.id);
                return result.ok ? null : { tone: "error", text: result.error };
              })}
            >
              <Trash2 size={14} aria-hidden />
              Delete key
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirmRemove(false)}>
              Keep it
            </Button>
          </span>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => setConfirmRemove(true)} disabled={pending}>
            <Trash2 size={14} aria-hidden />
            Remove
          </Button>
        )}
      </div>

      {feedback && (
        <Notice tone={feedback.tone} live>
          {feedback.text}
        </Notice>
      )}

      {row.recent.length > 0 && <RecentRuns runs={row.recent} timezone={timezone} />}
    </li>
  );
}

function RecentRuns({ runs, timezone }: { runs: SyncRunRow[]; timezone: string }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-ink-2">Recent reads ({runs.length})</summary>
      <ul className="mt-2 flex flex-col gap-1.5">
        {runs.map((run) => (
          <li key={run.id} className="flex flex-wrap items-baseline gap-x-2 text-xs">
            <span className="tabular-nums text-muted">{formatWhen(run.startedAt, timezone)}</span>
            <span className="font-medium">{REPORT_LABEL[run.report] ?? run.report}</span>
            <span className={run.status === "failed" ? "text-critical" : "text-ink-2"}>{RUN_LABEL[run.status] ?? run.status}</span>
            {run.message && <span className="text-ink-2">{run.message}</span>}
            <span className="text-muted">({run.trigger === "manual" ? "asked for" : "scheduled"})</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function KeyForm({ spec, account, onDone, onCancel }: { spec: SourceSpec; account: string; onDone: () => void; onCancel: () => void }) {
  const router = useRouter();
  const [accountText, setAccountText] = useState(account);
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [auto, setAuto] = useState(true);
  const [interval, setInterval_] = useState<number>(DEFAULT_INTERVAL_MINUTES[spec.source as ConnectionSource]);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const replacing = account !== "";

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await saveConnectionAction({ source: spec.source, account: accountText, keys, autoSync: auto, intervalMinutes: interval });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setKeys({});
      setSaved(result.data.detail);
      router.refresh();
    });
  }

  if (saved) {
    return (
      <div className="flex flex-col gap-3">
        <Notice tone="success" title="Key saved" live>
          {saved}
          {spec.syncs && " The first read starts within a minute."}
        </Notice>
        <div>
          <Button size="sm" onClick={onDone}>
            Done
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} aria-label={`${replacing ? "Replace" : "Add"} the ${spec.label} key`} className="flex flex-col gap-4 rounded-md border border-line-strong p-3" autoComplete="off">
      <p className="text-sm font-medium">{replacing ? `Replace the ${spec.label} key` : `Add the ${spec.label} key`}</p>

      <label className="flex flex-col gap-1.5 text-sm font-medium">
        {spec.accountLabel}
        <input type="text" required value={accountText} onChange={(event) => setAccountText(event.target.value)} readOnly={replacing} placeholder={spec.accountPlaceholder} className={FIELD} autoComplete="off" spellCheck={false} />
      </label>

      {spec.keys.map((field) => (
        <label key={field.key} className="flex flex-col gap-1.5 text-sm font-medium">
          {field.label}
          <input
            type={field.secret ? "password" : "text"}
            required={!field.optional}
            value={keys[field.key] ?? ""}
            onChange={(event) => setKeys((now) => ({ ...now, [field.key]: event.target.value }))}
            placeholder={field.placeholder}
            className={FIELD}
            autoComplete="off"
            spellCheck={false}
            data-lpignore="true"
          />
          {(field.help || field.optional) && <span className="text-xs font-normal text-ink-2">{field.help ?? "Optional"}</span>}
        </label>
      ))}

      {spec.syncs && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <label className="inline-flex items-center gap-2">
            <input type="checkbox" className={CHECKBOX} checked={auto} onChange={(event) => setAuto(event.target.checked)} />
            Read automatically
          </label>
          <select value={interval} disabled={!auto} onChange={(event) => setInterval_(Number(event.target.value))} className={`${FIELD} w-auto`} aria-label="How often">
            {INTERVAL_CHOICES.map((minutes) => (
              <option key={minutes} value={minutes}>
                {intervalLabel(minutes)}
              </option>
            ))}
          </select>
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-ink">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? (spec.syncs ? "Checking with the platform…" : "Saving…") : spec.syncs ? "Check and save" : "Save"}
        </Button>
        <Button variant="ghost" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
