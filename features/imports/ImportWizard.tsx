"use client";

import { Check, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { Notice } from "@/components/ui/Notice";
import { isFinished, isWorking, type DefinitionSummary, type HistoryRow, type ImportState, type SourceCard, type StoredMapping } from "@/lib/imports/state";
import type { ImportStrategy } from "@/lib/imports/types";
import { ApiError, importApi } from "./client";
import { MapStep } from "./MapStep";
import { ReviewStep } from "./ReviewStep";
import { RunStep } from "./RunStep";
import { EMPTY_SELECTION, resolveTarget, selectionQuery, type Selection } from "./selection";
import { SourceStep } from "./SourceStep";
import { UploadStep, type UploadLimits } from "./UploadStep";

const STEPS = ["Source", "Upload", "Columns", "Review", "Import"] as const;

type StepKey = "select" | "upload" | "map" | "review" | "run";
const STEP_INDEX: Record<StepKey, number> = { select: 0, upload: 1, map: 2, review: 3, run: 4 };

/** Which screen an import is on, from where it has got to. */
function stepOf(state: ImportState): StepKey {
  switch (state.status) {
    case "uploaded":
      return "map";
    case "queued_validation":
    case "validating":
    case "ready":
      return "review";
    case "failed":
      // A failure before validation produced a summary happened while checking; after it, while importing.
      return state.summary ? "run" : "review";
    default:
      return "run";
  }
}

function toApiError(caught: unknown): ApiError {
  if (caught instanceof ApiError) return caught;
  return new ApiError(0, caught instanceof Error ? caught.message : "Something went wrong. Please try again.");
}

function Stepper({ current }: { current: number }) {
  return (
    <ol aria-label="Import steps" className="flex flex-wrap items-center gap-x-2 gap-y-2 text-sm">
      {STEPS.map((label, index) => {
        const done = index < current;
        const active = index === current;
        return (
          <li key={label} aria-current={active ? "step" : undefined} className="flex items-center gap-2">
            <span
              className={`flex size-6 items-center justify-center rounded-full border text-xs font-medium ${
                active ? "border-ink bg-ink text-page" : done ? "border-ink text-ink" : "border-line-strong text-muted"
              }`}
            >
              {done ? <Check size={14} aria-hidden /> : index + 1}
            </span>
            <span className={active ? "font-medium" : done ? "text-ink-2" : "text-muted"}>
              {label}
              {(done || active) && <span className="sr-only">{done ? " (done)" : " (current step)"}</span>}
            </span>
            {index < STEPS.length - 1 && <span aria-hidden className="ml-1 hidden h-px w-6 bg-line-strong sm:block" />}
          </li>
        );
      })}
    </ol>
  );
}

export type ImportWizardProps = {
  cards: SourceCard[];
  definitions: DefinitionSummary[];
  unfinished: HistoryRow[];
  /** The import named in the URL, if any, as the server read it. The page remounts the wizard when the URL names a different one. */
  initialState: ImportState | null;
  /** A source and report named in the URL (the setup checklist links here), to start from. */
  initialSelection: Selection;
  /** Something the user should know on arrival, e.g. that a link pointed at an import that no longer exists. */
  notice: string | null;
  limits: UploadLimits;
  timeZone: string;
};

export function ImportWizard(props: ImportWizardProps) {
  const router = useRouter();
  const [state, setStateRaw] = useState<ImportState | null>(props.initialState);
  // Counts every change made to the import on this screen (a response to something the person did, a poll, starting over),
  // so a slower, older answer can tell that it has been overtaken.
  const changes = useRef(0);
  const setState = useCallback((next: ImportState | null) => {
    changes.current += 1;
    setStateRaw(next);
  }, []);
  const [selection, setSelection] = useState<Selection>(props.initialSelection);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());

  const step: StepKey = state ? stepOf(state) : uploading ? "upload" : "select";
  const target = resolveTarget(selection);

  // A wizard that opens on an import was handed the server's copy as of the page render, which can be a moment behind if
  // the person already pressed something while the page was loading (the upload hands over to a new page). Ask again,
  // and use the answer only if nothing has happened on this screen since asking: an answer that was slow to come back
  // can be older than a response the person has already seen (validation queued, say), and must not put the screen back.
  const openId = props.initialState?.id ?? null;
  useEffect(() => {
    if (!openId) return;
    const asked = changes.current;
    let superseded = false;
    importApi
      .get(openId)
      .then((latest) => {
        if (superseded || changes.current !== asked) return;
        setStateRaw((current) => (current && current.id === latest.id ? latest : current));
      })
      .catch(() => undefined);
    return () => {
      superseded = true;
    };
  }, [openId]);

  // Polling: while the importer has the file, ask how far along it is.
  const working = state !== null && isWorking(state.status);
  const workingId = state?.id ?? null;
  useEffect(() => {
    if (!working || !workingId) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;

    const tick = async () => {
      try {
        const next = await importApi.get(workingId);
        if (stopped) return;
        setState(next);
        if (isFinished(next.status)) router.refresh(); // the source cards and sidebar coverage have changed
      } catch (caught) {
        if (stopped) return;
        const problem = toApiError(caught);
        if (problem.status === 401 || problem.status === 404) {
          setError(problem);
          return; // there is nothing to keep polling for
        }
        // a dropped connection or a restarting server: just try again
      }
      timer = setTimeout(tick, 1000);
    };
    timer = setTimeout(tick, 700);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [working, workingId, router, setState]);

  // When the screen changes, move keyboard and screen-reader focus to its heading. A wizard that opens on an
  // import (after an upload, or a link to one) does the same; a fresh one leaves focus where it is.
  const lastStep = useRef<StepKey | null>(null);
  const opensOnImport = props.initialState !== null;
  useEffect(() => {
    const previous = lastStep.current;
    lastStep.current = step;
    if (previous === step || (previous === null && !opensOnImport)) return;
    root.current?.querySelector<HTMLElement>("[data-step-heading]")?.focus();
  }, [step, opensOnImport]);

  /** Back to the first screen. The URL is what names the open import, so it changes too, and the page re-renders with fresh data. */
  function startOver(next: Selection = EMPTY_SELECTION) {
    setState(null);
    setSelection(next);
    setUploading(false);
    setError(null);
    const query = selectionQuery(next);
    router.replace(query ? `/data/import-center?${query}` : "/data/import-center", { scroll: false });
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (caught) {
      setError(toApiError(caught));
    } finally {
      setBusy(false);
    }
  }

  /** Waits for any quiet background save of the mapping to land, so a later request can't be overtaken by it. */
  const settle = () => saving.current;

  function saveDraft(mapping: StoredMapping): Promise<void> {
    saving.current = saving.current
      .then(async () => {
        if (state) await importApi.saveMapping(state.id, { fields: mapping.fields, dateOrders: mapping.dateOrders });
      })
      .catch((caught: unknown) => setError(toApiError(caught)));
    return saving.current;
  }

  const actions = {
    uploaded: (next: ImportState) => {
      // The URL names the open import, so the page re-renders for it and mounts a fresh wizard on the server's copy.
      // Nothing is shown here in the meantime: the upload screen keeps saying it is reading the file, so there is no
      // screen about to be replaced that the person could press something on (an answer to that would be lost).
      router.replace(`/data/import-center?import=${next.id}`, { scroll: false });
    },
    reread: (edit: { headerRow?: number; sheetName?: string }) =>
      run(async () => {
        if (!state) return;
        await settle();
        setState(await importApi.saveMapping(state.id, edit));
      }),
    check: (mapping: StoredMapping | null) =>
      run(async () => {
        if (!state) return;
        await settle();
        if (mapping && state.definition) await importApi.saveMapping(state.id, { fields: mapping.fields, dateOrders: mapping.dateOrders });
        setState(await importApi.validate(state.id));
      }),
    retry: () =>
      run(async () => {
        if (state) setState(await importApi.validate(state.id));
      }),
    backToMapping: () =>
      run(async () => {
        if (state) setState(await importApi.saveMapping(state.id, {}));
      }),
    confirm: (choice: { strategy: ImportStrategy; saveMapping: boolean }) =>
      run(async () => {
        if (state) setState(await importApi.confirm(state.id, choice));
      }),
    discard: () =>
      run(async () => {
        if (!state) return;
        await importApi.cancel(state.id);
        startOver();
      }),
    replace: () =>
      run(async () => {
        if (!state) return;
        await importApi.cancel(state.id);
        const custom = state.source === "custom";
        startOver({
          source: state.source,
          sourceName: custom ? state.sourceLabel : "",
          reportType: custom ? null : state.reportType,
          reportName: custom ? state.reportLabel : "",
        });
      }),
    rollback: () =>
      run(async () => {
        if (!state) return;
        await importApi.rollback(state.id);
        setState(await importApi.get(state.id));
        router.refresh();
      }),
    discardUnfinished: (importId: string) =>
      run(async () => {
        await importApi.cancel(importId);
        router.refresh();
      }),
  };

  let content;
  if (state && state.status === "uploaded" && !state.preview) {
    content = (
      <section aria-labelledby="step-title" className="flex flex-col gap-4">
        <h2 id="step-title" data-step-heading tabIndex={-1} className="text-base font-semibold focus:outline-none">
          This upload didn&apos;t finish
        </h2>
        <Notice tone="warning">The file never finished arriving, so there is nothing to continue with. Discard it and upload the file again.</Notice>
        <div>
          <ConfirmButton variant="secondary" confirmLabel="Yes, discard it" disabled={busy} onConfirm={actions.discard}>
            <Trash2 size={16} aria-hidden />
            Discard and start over
          </ConfirmButton>
        </div>
      </section>
    );
  } else if (!state && step === "upload" && target) {
    content = (
      <UploadStep target={target} limits={props.limits} onUploaded={actions.uploaded} onBack={() => setUploading(false)} />
    );
  } else if (!state) {
    content = (
      <SourceStep
        cards={props.cards}
        definitions={props.definitions}
        unfinished={props.unfinished}
        selection={selection}
        timeZone={props.timeZone}
        onSelect={setSelection}
        onContinue={() => setUploading(true)}
        onDiscardUnfinished={actions.discardUnfinished}
      />
    );
  } else if (step === "map") {
    content = (
      <MapStep
        state={state}
        timeZone={props.timeZone}
        busy={busy}
        onReread={actions.reread}
        onSaveDraft={saveDraft}
        onCheck={actions.check}
        onReplace={actions.replace}
      />
    );
  } else if (step === "review") {
    content = (
      <ReviewStep
        state={state}
        timeZone={props.timeZone}
        busy={busy}
        onConfirm={actions.confirm}
        onBackToMapping={actions.backToMapping}
        onDiscard={actions.discard}
        onRetry={actions.retry}
      />
    );
  } else {
    content = (
      <RunStep
        state={state}
        busy={busy}
        onRetry={actions.retry}
        onBackToMapping={actions.backToMapping}
        onDiscard={actions.discard}
        onRollback={actions.rollback}
        onAnother={() => startOver()}
      />
    );
  }

  return (
    <div ref={root} className="flex flex-col gap-6">
      <Stepper current={STEP_INDEX[step]} />

      {props.notice && !state && <Notice tone="warning">{props.notice}</Notice>}
      {error && (
        <Notice tone="error" title="That didn't work">
          {error.message}
          {error.status === 401 && (
            <>
              {" "}
              <Link href="/login" className="underline underline-offset-2">
                Sign in again
              </Link>
              .
            </>
          )}
        </Notice>
      )}

      {content}

    </div>
  );
}
