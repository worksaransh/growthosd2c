"use client";

import { ArrowLeft, CircleCheck, Download, History, Info, LoaderCircle, RotateCcw, Trash2, Undo2, Upload } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button, buttonClasses } from "@/components/ui/Button";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { Notice } from "@/components/ui/Notice";
import { formatInteger } from "@/lib/format";
import type { ImportState } from "@/lib/imports/state";

/** After this long in the queue, say that the importer process might not be running. */
const QUEUE_PATIENCE_MS = 8000;

function QueueHint() {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), QUEUE_PATIENCE_MS);
    return () => clearTimeout(timer);
  }, []);
  if (!late) return null;
  return (
    <Notice tone="warning" title="Still waiting for the importer">
      Files are processed by a separate importer process. If you started the app with <code className="font-mono text-xs">npm run dev</code> it should
      already be running; otherwise start it with <code className="font-mono text-xs">npm run worker</code> and this will carry on by itself.
    </Notice>
  );
}

type ProgressPanelProps = { state: ImportState; title: string };

export function ProgressPanel({ state, title }: ProgressPanelProps) {
  const queued = state.status === "queued_validation" || state.status === "queued_import";
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-lg border border-line bg-surface p-5" aria-live="polite">
        <div className="flex items-center gap-3">
          <LoaderCircle size={20} aria-hidden className="shrink-0 text-accent motion-safe:animate-spin" />
          <div className="min-w-0">
            <p className="text-sm font-medium">{title}</p>
            <p className="text-xs text-muted">
              {queued ? "Waiting for the importer to pick this up…" : `${state.stage ?? "Working"}${state.progress > 0 ? ` · ${state.progress}%` : ""}`}
            </p>
          </div>
        </div>
        <div
          role="progressbar"
          aria-label={title}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={queued ? undefined : state.progress}
          className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-line"
        >
          <div
            className={`h-full rounded-full bg-accent transition-[width] ${queued ? "w-full motion-safe:animate-pulse" : ""}`}
            style={queued ? undefined : { width: `${state.progress}%` }}
          />
        </div>
      </div>
      {queued && <QueueHint key={`${state.id}-${state.status}`} />}
    </div>
  );
}

type FailedPanelProps = {
  state: ImportState;
  busy: boolean;
  onRetry: () => Promise<void>;
  onBackToMapping: () => Promise<void>;
  onDiscard: () => Promise<void>;
};

export function FailedPanel({ state, busy, onRetry, onBackToMapping, onDiscard }: FailedPanelProps) {
  return (
    <div className="flex flex-col gap-4">
      <Notice tone="error" title={state.summary ? "The import didn't finish" : "The file couldn't be checked"}>
        {state.error ?? "Something went wrong."}
      </Notice>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" disabled={busy} onClick={() => void onRetry()}>
          <RotateCcw size={16} aria-hidden />
          Check the file again
        </Button>
        <Button disabled={busy} onClick={() => void onBackToMapping()}>
          <ArrowLeft size={16} aria-hidden />
          Back to the columns
        </Button>
        <ConfirmButton variant="ghost" confirmLabel="Yes, discard it" disabled={busy} onConfirm={onDiscard}>
          <Trash2 size={16} aria-hidden />
          Discard import
        </ConfirmButton>
      </div>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-line bg-surface p-3.5">
      <dt className="text-xs text-ink-2">{label}</dt>
      <dd className="mt-1 text-xl font-semibold tabular-nums">{formatInteger(value)}</dd>
    </div>
  );
}

type RunStepProps = {
  state: ImportState;
  busy: boolean;
  onRetry: () => Promise<void>;
  onBackToMapping: () => Promise<void>;
  onDiscard: () => Promise<void>;
  onRollback: () => Promise<void>;
  onAnother: () => void;
};

export function RunStep({ state, busy, onRetry, onBackToMapping, onDiscard, onRollback, onAnother }: RunStepProps) {
  const summary = state.summary;
  const heading = (title: string) => (
    <h2 id="step-title" data-step-heading tabIndex={-1} className="text-base font-semibold focus:outline-none">
      {title}
    </h2>
  );
  const rejected = summary ? summary.invalidRows + summary.duplicateRows : 0;

  if (state.status === "queued_import" || state.status === "importing") {
    return (
      <section aria-labelledby="step-title" className="flex flex-col gap-4">
        {heading("Importing")}
        <ProgressPanel state={state} title={`Importing ${state.fileName}`} />
      </section>
    );
  }

  if (state.status === "failed") {
    return (
      <section aria-labelledby="step-title" className="flex flex-col gap-4">
        {heading("Import failed")}
        <FailedPanel state={state} busy={busy} onRetry={onRetry} onBackToMapping={onBackToMapping} onDiscard={onDiscard} />
      </section>
    );
  }

  if (state.status === "cancelled") {
    return (
      <section aria-labelledby="step-title" className="flex flex-col gap-4">
        {heading("Import cancelled")}
        <Notice tone="info" title="Nothing was imported">
          This import was cancelled and its file was deleted.
        </Notice>
        <div>
          <Button variant="primary" onClick={onAnother}>
            <Upload size={16} aria-hidden />
            Start a new import
          </Button>
        </div>
      </section>
    );
  }

  if (state.status === "rolled_back") {
    return (
      <section aria-labelledby="step-title" className="flex flex-col gap-4">
        {heading("Import rolled back")}
        <Notice tone="info" title="This import was undone">
          Everything it loaded has been removed. The original file is still stored, and the record of this import stays in the history.
        </Notice>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={onAnother}>
            <Upload size={16} aria-hidden />
            Import another file
          </Button>
          <Link href="/data/import-history" className={buttonClasses("secondary")}>
            <History size={16} aria-hidden />
            Import history
          </Link>
        </div>
      </section>
    );
  }

  // complete
  const imported = summary?.imported;
  const loads = state.definition?.loads ?? false;
  return (
    <section aria-labelledby="step-title" className="flex flex-col gap-5">
      <div className="flex items-start gap-3">
        <CircleCheck size={24} aria-hidden className="mt-0.5 shrink-0 text-good" />
        <div>
          {heading("Import complete")}
          <p className="mt-1 text-sm text-ink-2">
            {state.fileName} · {state.sourceLabel} · {state.reportLabel}
          </p>
        </div>
      </div>

      {loads && imported ? (
        <dl className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3">
          <Tile label="Records created" value={imported.created} />
          <Tile label="Records updated" value={imported.updated} />
          <Tile label="Already existed, left alone" value={imported.skipped} />
          <Tile label="Rows rejected" value={rejected} />
        </dl>
      ) : (
        <>
          <dl className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3">
            <Tile label="Rows stored" value={summary?.validRows ?? 0} />
            <Tile label="Rows rejected" value={rejected} />
          </dl>
          <Notice tone="info" title="Not in any dashboard yet">
            There is no importer for {state.reportLabel} yet, so these rows are stored exactly as uploaded and traceable to this import. They
            don&apos;t feed a dashboard until an importer for this report exists.
          </Notice>
        </>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" onClick={onAnother}>
          <Upload size={16} aria-hidden />
          Import another file
        </Button>
        <Link href="/data/import-history" className={buttonClasses("secondary")}>
          <History size={16} aria-hidden />
          Import history
        </Link>
        {rejected > 0 && (
          <a href={`/api/imports/${state.id}/errors`} download className={buttonClasses("secondary")}>
            <Download size={16} aria-hidden />
            Rejected rows
          </a>
        )}
        <ConfirmButton variant="ghost" confirmLabel="Yes, roll it back" disabled={busy} onConfirm={onRollback}>
          <Undo2 size={16} aria-hidden />
          Roll back
        </ConfirmButton>
      </div>
      <p className="flex items-center gap-1.5 text-xs text-muted">
        <Info size={12} aria-hidden />
        Rolling back removes everything this import loaded. It can&apos;t be redone; you would upload the file again.
      </p>
    </section>
  );
}
