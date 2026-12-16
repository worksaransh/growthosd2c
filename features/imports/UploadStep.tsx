"use client";

import { ArrowLeft, CloudUpload, Download, FileSpreadsheet, X } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import type { ImportState } from "@/lib/imports/state";
import { sampleFileFor } from "@/lib/samples/files";
import { ApiError, uploadFile } from "./client";
import { formatBytes } from "./format";
import type { Target } from "./selection";

export type UploadLimits = { csvBytes: number; xlsxBytes: number };

const ACCEPT = ".csv,.tsv,.txt,.xlsx";

/** The same checks the server makes, so an obviously wrong file is turned away before it is sent. */
function checkFile(file: File, limits: UploadLimits): string | null {
  const name = file.name.toLowerCase();
  const isXlsx = name.endsWith(".xlsx");
  if (name.endsWith(".xls")) {
    return "Old .xls files can't be read. Open it in Excel and save it as .xlsx or .csv, then upload that.";
  }
  if (!isXlsx && !/\.(csv|tsv|txt)$/.test(name)) {
    return "Only .csv, .tsv, .txt and .xlsx files can be imported.";
  }
  if (file.size === 0) return "That file is empty.";
  const limit = isXlsx ? limits.xlsxBytes : limits.csvBytes;
  if (file.size > limit) {
    return `That file is ${formatBytes(file.size)}, over the ${formatBytes(limit)} limit.${isXlsx ? " Export it as a .csv instead; CSVs can be larger." : ""}`;
  }
  return null;
}

type Sending = { name: string; size: number; loaded: number };

type UploadStepProps = {
  target: Target;
  limits: UploadLimits;
  onUploaded: (state: ImportState) => void;
  onBack: () => void;
};

export function UploadStep({ target, limits, onUploaded, onBack }: UploadStepProps) {
  const [dragging, setDragging] = useState(false);
  const [sending, setSending] = useState<Sending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);
  const handover = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Leaving the page mid-upload stops it, rather than leaving a half-sent file behind.
  useEffect(
    () => () => {
      controller.current?.abort();
      if (handover.current) clearTimeout(handover.current);
    },
    [],
  );

  async function send(file: File) {
    const problem = checkFile(file, limits);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setSending({ name: file.name, size: file.size, loaded: 0 });

    const abort = new AbortController();
    controller.current = abort;
    try {
      const state = await uploadFile({
        file,
        source: target.source,
        sourceName: target.sourceName,
        reportType: target.reportType,
        signal: abort.signal,
        onProgress: (loaded) => setSending((current) => current && { ...current, loaded }),
      });
      controller.current = null;
      // The page is about to be replaced by one that opens this import. Until it is, keep saying the file is being
      // read; if that never happens, say so rather than leave the person watching a progress bar.
      onUploaded(state);
      handover.current = setTimeout(() => {
        setSending(null);
        setError("The file was uploaded, but opening it is taking too long. Reload this page: the file is kept, and listed under Unfinished imports.");
      }, 20_000);
      return;
    } catch (caught) {
      if (!(caught instanceof DOMException && caught.name === "AbortError")) {
        setError(caught instanceof ApiError || caught instanceof Error ? caught.message : "The upload failed. Please try again.");
      }
    }
    controller.current = null;
    setSending(null);
  }

  function onDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setDragging(false);
    if (sending) return;
    const files = event.dataTransfer.files;
    if (files.length > 1) {
      setError("Upload one file at a time.");
      return;
    }
    if (files[0]) void send(files[0]);
  }

  const percent = sending ? Math.min(100, Math.round((sending.loaded / sending.size) * 100)) : 0;
  const reading = sending !== null && percent >= 100;
  const sample = sampleFileFor(target.source, target.reportType);

  return (
    <section aria-labelledby="step-title">
      <h2 id="step-title" data-step-heading tabIndex={-1} className="text-base font-semibold focus:outline-none">
        Choose the file
      </h2>
      <p className="mt-1 text-sm text-ink-2">
        <span className="font-medium text-ink">
          {target.sourceLabel} · {target.reportLabel}
        </span>
        {" · "}
        <button type="button" onClick={onBack} disabled={sending !== null} className="underline underline-offset-2 hover:text-ink disabled:opacity-50">
          Change
        </button>
      </p>

      <div className="mt-4">
        {sending ? (
          <div className="rounded-lg border border-line bg-surface p-5" aria-live="polite">
            <div className="flex items-start gap-3">
              <FileSpreadsheet size={20} aria-hidden className="mt-0.5 shrink-0 text-ink-2" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{sending.name}</p>
                <p className="text-xs text-muted">
                  {reading ? "Reading the file and looking at its columns…" : `${formatBytes(sending.loaded)} of ${formatBytes(sending.size)}`}
                </p>
              </div>
              {!reading && (
                <Button variant="ghost" onClick={() => controller.current?.abort()}>
                  <X size={16} aria-hidden />
                  Cancel
                </Button>
              )}
            </div>
            <div
              role="progressbar"
              aria-label="Upload progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={reading ? undefined : percent}
              className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-line"
            >
              <div
                className={`h-full rounded-full bg-accent ${reading ? "w-full motion-safe:animate-pulse" : ""}`}
                style={reading ? undefined : { width: `${percent}%` }}
              />
            </div>
          </div>
        ) : (
          <label
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={`flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed px-6 py-12 text-center transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent ${
              dragging ? "border-accent bg-wash" : "border-line-strong bg-surface hover:bg-wash"
            }`}
          >
            <input
              type="file"
              accept={ACCEPT}
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = ""; // so choosing the same file again still fires
                if (file) void send(file);
              }}
            />
            <span className="flex size-11 items-center justify-center rounded-full border border-line text-ink-2">
              <CloudUpload size={22} aria-hidden />
            </span>
            <span className="text-sm font-medium">{dragging ? "Drop the file to upload it" : "Drop a file here, or browse"}</span>
            <span className="text-xs text-muted">
              CSV, TSV or Excel (.xlsx) · up to {formatBytes(limits.csvBytes)} (Excel up to {formatBytes(limits.xlsxBytes)})
            </span>
          </label>
        )}
      </div>

      {error && (
        <div className="mt-4">
          <Notice tone="error" title="That file can't be used">
            {error}
          </Notice>
        </div>
      )}

      {sample && !sending && (
        <p className="mt-4 text-sm text-ink-2">
          No file handy?{" "}
          <a href={`/api/samples/${sample.id}`} download className="inline-flex items-center gap-1 font-medium text-ink underline underline-offset-2">
            <Download size={14} aria-hidden />
            Download a sample file
          </a>{" "}
          to try it. {sample.about} It&apos;s named SAMPLE-…, so every screen that uses it says it is sample data, and Import History can roll it back.
        </p>
      )}

      <div className="mt-6">
        <Button variant="ghost" onClick={onBack} disabled={sending !== null}>
          <ArrowLeft size={16} aria-hidden />
          Back
        </Button>
      </div>
    </section>
  );
}
