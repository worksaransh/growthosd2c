"use client";

import { ArrowLeft, CircleCheck, CircleX, Copy, Download, Info, Rows3, Trash2, TriangleAlert, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { Button, buttonClasses } from "@/components/ui/Button";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { Notice } from "@/components/ui/Notice";
import { formatInteger } from "@/lib/format";
import type { ImportState } from "@/lib/imports/state";
import type { ImportStrategy, SummaryIssue } from "@/lib/imports/types";
import { formatRange, formatWhen } from "./format";
import { FailedPanel, ProgressPanel } from "./RunStep";

const ISSUE_TITLE: Record<string, string> = {
  required_missing: "Required value missing",
  invalid_number: "Not a number",
  invalid_integer: "Not a whole number",
  invalid_boolean: "Not a yes / no value",
  invalid_date: "Not a valid date",
  extra_cells: "More cells than columns",
  negative_value: "Negative value",
  summary_row: "Totals rows skipped",
  duplicate_row: "Duplicate rows",
  // Stock files
  future_stock_date: "Dated after today",
  mangled_sku: "SKU damaged by Excel",
  bad_quantity: "Not a whole number of units",
  negative_stock: "Quantity below zero",
  no_quantity: "No quantity on the row",
};

function issueTitle(issue: SummaryIssue, fieldLabel: string | undefined): string {
  const base = ISSUE_TITLE[issue.code] ?? issue.code.replace(/_/g, " ");
  return fieldLabel ? `${base}: ${fieldLabel}` : base;
}

function Stat({ icon: Icon, iconClass, label, value }: { icon: LucideIcon; iconClass: string; label: string; value: number }) {
  return (
    <div className="rounded-lg border border-line bg-surface p-3.5">
      <dt className="flex items-center gap-1.5 text-xs text-ink-2">
        <Icon size={14} aria-hidden className={iconClass} />
        {label}
      </dt>
      <dd className="mt-1 text-xl font-semibold tabular-nums">{formatInteger(value)}</dd>
    </div>
  );
}

const STRATEGIES: { value: ImportStrategy; title: string; detail: string }[] = [
  { value: "update_existing", title: "Update it", detail: "Replace the record's values with the ones in this file." },
  { value: "skip_existing", title: "Leave it alone", detail: "Only add records that are new; existing ones keep their values." },
];

type ReviewStepProps = {
  state: ImportState;
  timeZone: string;
  busy: boolean;
  onConfirm: (choice: { strategy: ImportStrategy; saveMapping: boolean }) => Promise<void>;
  onBackToMapping: () => Promise<void>;
  onDiscard: () => Promise<void>;
  onRetry: () => Promise<void>;
};

export function ReviewStep({ state, timeZone, busy, onConfirm, onBackToMapping, onDiscard, onRetry }: ReviewStepProps) {
  const [strategy, setStrategy] = useState<ImportStrategy>(state.options?.strategy ?? "update_existing");
  const [saveMapping, setSaveMapping] = useState(true);

  const heading = (title: string) => (
    <h2 id="step-title" data-step-heading tabIndex={-1} className="text-base font-semibold focus:outline-none">
      {title}
    </h2>
  );

  if (state.status === "queued_validation" || state.status === "validating") {
    return (
      <section aria-labelledby="step-title" className="flex flex-col gap-4">
        {heading("Checking your file")}
        <ProgressPanel state={state} title={`Checking ${state.fileName}`} />
      </section>
    );
  }

  if (state.status === "failed" || !state.summary) {
    return (
      <section aria-labelledby="step-title" className="flex flex-col gap-4">
        {heading("The file couldn't be checked")}
        <FailedPanel state={state} busy={busy} onRetry={onRetry} onBackToMapping={onBackToMapping} onDiscard={onDiscard} />
      </section>
    );
  }

  const summary = state.summary;
  const loads = state.definition?.loads ?? false;
  const fieldLabel = (key: string | undefined) => state.definition?.fields.find((field) => field.key === key)?.label;
  const rejected = summary.invalidRows + summary.duplicateRows;
  const errors = summary.issues.filter((issue) => issue.severity === "error");
  const warnings = summary.issues.filter((issue) => issue.severity === "warning");
  const nothingToImport = summary.validRows === 0;

  return (
    <section aria-labelledby="step-title" className="flex flex-col gap-6">
      <div>
        {heading("Review before importing")}
        <p className="mt-1 text-sm text-ink-2">
          {nothingToImport
            ? "No rows in this file can be imported."
            : `${formatInteger(summary.validRows)} of ${formatInteger(summary.totalRows)} rows are ready to import.`}
          {summary.dateRange && ` They cover ${formatRange(summary.dateRange)}.`}
          {loads && summary.newRecords !== null && summary.existingRecords !== null && (
            <>
              {" "}
              {formatInteger(summary.newRecords)} would be new and {formatInteger(summary.existingRecords)} already exist.
            </>
          )}
        </p>
      </div>

      <dl className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-3">
        <Stat icon={Rows3} iconClass="text-ink-2" label="Rows checked" value={summary.totalRows} />
        <Stat icon={CircleCheck} iconClass="text-good" label="Ready to import" value={summary.validRows} />
        {summary.invalidRows > 0 && <Stat icon={CircleX} iconClass="text-critical" label="Rejected (invalid)" value={summary.invalidRows} />}
        {summary.duplicateRows > 0 && <Stat icon={Copy} iconClass="text-warning" label="Duplicates in the file" value={summary.duplicateRows} />}
        {summary.summaryRows > 0 && <Stat icon={Info} iconClass="text-ink-2" label="Totals rows skipped" value={summary.summaryRows} />}
        {summary.warningRows > 0 && <Stat icon={TriangleAlert} iconClass="text-warning" label="Rows with warnings" value={summary.warningRows} />}
      </dl>

      {state.duplicateFileOf && (
        <Notice tone="warning" title="This exact file was imported before">
          <strong>{state.duplicateFileOf.fileName}</strong> has identical contents and was imported on {formatWhen(state.duplicateFileOf.at, timeZone)}.
        </Notice>
      )}
      {summary.overlaps.length > 0 && (
        <Notice tone="warning" title="Some of these dates were imported before">
          <ul className="mt-1 list-disc pl-5">
            {summary.overlaps.map((overlap) => (
              <li key={overlap.importId}>
                {overlap.fileName}: {formatRange({ from: overlap.from, to: overlap.to })}
              </li>
            ))}
          </ul>
          <p className="mt-1">Make sure you aren&apos;t importing the same period twice.</p>
        </Notice>
      )}

      {summary.issues.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-semibold">What was found</h3>
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
            {[...errors, ...warnings].map((issue) => {
              const SeverityIcon = issue.severity === "error" ? CircleX : TriangleAlert;
              return (
                <li key={`${issue.code}-${issue.field ?? ""}`} className="px-4 py-3">
                  <details>
                    <summary className="flex cursor-pointer items-start gap-2 text-sm">
                      <SeverityIcon size={16} aria-hidden className={`mt-0.5 shrink-0 ${issue.severity === "error" ? "text-critical" : "text-warning"}`} />
                      <span>
                        <span className="font-medium">{issueTitle(issue, fieldLabel(issue.field))}</span>
                        <span className="text-ink-2">
                          {" "}
                          · {formatInteger(issue.count)} row{issue.count === 1 ? "" : "s"}
                          {issue.severity === "error" ? ", rejected" : ""}
                        </span>
                      </span>
                    </summary>
                    <ul className="mt-2 space-y-1 pl-6 text-xs text-ink-2">
                      {issue.examples.map((example) => (
                        <li key={example.row}>
                          Row {formatInteger(example.row)}: {example.message}
                          {example.value ? ` (“${example.value}”)` : ""}
                        </li>
                      ))}
                      {issue.count > issue.examples.length && (
                        <li className="text-muted">…and {formatInteger(issue.count - issue.examples.length)} more</li>
                      )}
                    </ul>
                  </details>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {rejected > 0 && (
        <div>
          <a href={`/api/imports/${state.id}/errors`} download className={buttonClasses("secondary")}>
            <Download size={16} aria-hidden />
            Download the {formatInteger(rejected)} rejected rows
          </a>
          <p className="mt-1.5 text-xs text-muted">A CSV with each row&apos;s number in your file, why it was rejected, and its values.</p>
        </div>
      )}

      <form
        className="flex flex-col gap-4 rounded-lg border border-line bg-surface p-5"
        onSubmit={(event) => {
          event.preventDefault();
          void onConfirm({ strategy, saveMapping: saveMapping && state.mapping !== null });
        }}
      >
        {loads && (
          <fieldset>
            <legend className="text-sm font-medium">If a record in this file already exists</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {STRATEGIES.map((option) => (
                <label
                  key={option.value}
                  className="relative flex cursor-pointer flex-col rounded-md border border-line px-3 py-2.5 transition-colors hover:bg-wash has-checked:border-ink has-checked:ring-1 has-checked:ring-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
                >
                  <input
                    type="radio"
                    name="strategy"
                    value={option.value}
                    checked={strategy === option.value}
                    onChange={() => setStrategy(option.value)}
                    className="sr-only"
                  />
                  <span className="pr-6 text-sm font-medium">{option.title}</span>
                  <span className="text-xs text-ink-2">{option.detail}</span>
                  {strategy === option.value && <CircleCheck size={16} aria-hidden className="absolute right-3 top-3 text-ink" />}
                </label>
              ))}
            </div>
          </fieldset>
        )}

        {!loads && !nothingToImport && (
          <Notice tone="info" title="Stored only">
            There is no importer for {state.reportLabel} yet. Importing keeps these {formatInteger(summary.validRows)} rows exactly as uploaded, but they
            won&apos;t appear in a dashboard until an importer exists.
          </Notice>
        )}

        {state.mapping && (
          <label className="flex items-start gap-2.5 text-sm">
            <input type="checkbox" checked={saveMapping} onChange={(event) => setSaveMapping(event.target.checked)} className="mt-0.5 size-4 accent-[var(--accent)]" />
            <span>
              Remember this column mapping
              <span className="block text-xs text-muted">It is applied automatically the next time you upload a file with these exact headers.</span>
            </span>
          </label>
        )}

        {nothingToImport && (
          <Notice tone="error" title="Nothing to import">
            Every row was rejected or skipped. Fix the problems in your file and upload it again, or go back and check the column mapping.
          </Notice>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button disabled={busy} onClick={() => void onBackToMapping()}>
              <ArrowLeft size={16} aria-hidden />
              Back to the columns
            </Button>
            <ConfirmButton variant="ghost" confirmLabel="Yes, discard it" disabled={busy} onConfirm={onDiscard}>
              <Trash2 size={16} aria-hidden />
              Discard import
            </ConfirmButton>
          </div>
          <Button type="submit" variant="primary" disabled={busy || nothingToImport}>
            {loads ? "Import" : "Store"} {formatInteger(summary.validRows)} row{summary.validRows === 1 ? "" : "s"}
          </Button>
        </div>
      </form>
    </section>
  );
}
