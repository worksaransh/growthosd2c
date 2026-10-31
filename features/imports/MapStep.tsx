"use client";

import { ArrowRight, FileSpreadsheet, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { Notice } from "@/components/ui/Notice";
import { formatInteger } from "@/lib/format";
import { typeCompatible } from "@/lib/imports/compat";
import { HEADER_SCAN_ROWS, type FieldInfo, type ImportState, type StoredMapping } from "@/lib/imports/state";
import type { ColumnProfile, DateOrder, FieldType, InferredType, Preview } from "@/lib/imports/types";
import { formatBytes, formatDay, formatWhen } from "./format";
import { PreviewTable } from "./PreviewTable";

const FIELD_TYPE_LABEL: Record<FieldType, string> = {
  string: "Text",
  id: "ID",
  integer: "Whole number",
  decimal: "Number",
  currency: "Amount",
  percent: "Percentage",
  boolean: "Yes / no",
  date: "Date",
  datetime: "Date and time",
};

const COLUMN_TYPE_LABEL: Record<InferredType, string> = {
  string: "text",
  id: "ID",
  integer: "whole number",
  decimal: "number",
  currency: "amount",
  percent: "percent",
  boolean: "yes / no",
  date: "date",
  datetime: "date and time",
  empty: "empty",
};

// How a warning describes what a column holds, and what a field wants, in a sentence.
const CONTAINS: Record<InferredType, string> = {
  string: "text",
  id: "IDs",
  integer: "whole numbers",
  decimal: "decimal numbers",
  currency: "amounts of money",
  percent: "percentages",
  boolean: "yes / no values",
  date: "dates",
  datetime: "dates and times",
  empty: "nothing",
};

const EXPECTS: Record<FieldType, string> = {
  string: "text",
  id: "an ID",
  integer: "whole numbers",
  decimal: "numbers",
  currency: "amounts of money",
  percent: "percentages",
  boolean: "yes / no values",
  date: "dates",
  datetime: "dates and times",
};

const DATE_ORDERS: { value: DateOrder; label: string }[] = [
  { value: "DMY", label: "Day / month / year (31/12/2026)" },
  { value: "MDY", label: "Month / day / year (12/31/2026)" },
  { value: "YMD", label: "Year / month / day (2026-12-31)" },
];

const selectClass = "h-9 w-full rounded-md border border-line-strong bg-surface px-2 text-sm";

type MapStepProps = {
  state: ImportState;
  timeZone: string;
  busy: boolean;
  /** Re-reads the file with a different header row or sheet. */
  onReread: (edit: { headerRow?: number; sheetName?: string }) => Promise<void>;
  /** Saves the mapping quietly while it is being edited, so a reload doesn't lose it. */
  onSaveDraft: (mapping: StoredMapping) => Promise<void>;
  /** Saves the final mapping and asks the importer to check the file. */
  onCheck: (mapping: StoredMapping | null) => Promise<void>;
  onReplace: () => Promise<void>;
};

export function MapStep(props: MapStepProps) {
  // Re-reading the file (a new header row or sheet) produces a fresh suggested mapping, so the editor starts over.
  const reread = `${props.state.options?.headerRow}|${props.state.options?.sheetName ?? ""}`;
  return <MapEditor key={reread} {...props} />;
}

function MapEditor({ state, timeZone, busy, onReread, onSaveDraft, onCheck, onReplace }: MapStepProps) {
  const preview = state.preview as Preview;
  const definition = state.definition;
  const [draft, setDraft] = useState<StoredMapping | null>(state.mapping);
  const [headerRow, setHeaderRow] = useState(String(preview.headerRow));
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, []);

  function edit(next: StoredMapping) {
    setDraft(next);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null;
      void onSaveDraft(next);
    }, 600);
  }

  async function check() {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    await onCheck(draft);
  }

  const missing = definition && draft ? definition.fields.filter((field) => field.required && !draft.fields[field.key]) : [];
  const usedBy = new Map<string, FieldInfo>();
  if (definition && draft) {
    for (const field of definition.fields) {
      const header = draft.fields[field.key];
      if (header) usedBy.set(header, field);
    }
  }

  const mismatch = state.detected && (state.detected.source !== state.source || state.detected.reportType !== state.reportType);
  const headerRowNumber = Number(headerRow);
  const headerRowValid = Number.isInteger(headerRowNumber) && headerRowNumber >= 1 && headerRowNumber <= HEADER_SCAN_ROWS;

  return (
    <section aria-labelledby="step-title" className="flex flex-col gap-6">
      <div>
        <h2 id="step-title" data-step-heading tabIndex={-1} className="text-base font-semibold focus:outline-none">
          Check the columns
        </h2>
        <p className="mt-1 text-sm text-ink-2">
          {definition
            ? "Confirm which column of your file feeds each field. Nothing is imported until you review the results."
            : "Here is how the file was read. Nothing is imported until you review the results."}
        </p>
      </div>

      <div className="rounded-lg border border-line bg-surface p-4">
        <div className="flex flex-wrap items-start gap-3">
          <FileSpreadsheet size={20} aria-hidden className="mt-0.5 shrink-0 text-ink-2" />
          <div className="min-w-0 flex-1 basis-60">
            <p className="truncate text-sm font-medium">{state.fileName}</p>
            <p className="text-xs text-muted">
              {state.sourceLabel} · {state.reportLabel} · {formatBytes(state.fileSize)} · {formatInteger(preview.rowCount)} rows
              {preview.dateGuess && ` · ${preview.dateGuess.column}: ${formatDay(preview.dateGuess.from)} to ${formatDay(preview.dateGuess.to)}`}
            </p>
          </div>
          <ConfirmButton variant="ghost" confirmLabel="Yes, replace it" onConfirm={onReplace} disabled={busy}>
            Replace file
          </ConfirmButton>
        </div>

        <form
          className="mt-4 flex flex-wrap items-end gap-x-4 gap-y-3 border-t border-line pt-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (headerRowValid && headerRowNumber !== preview.headerRow) void onReread({ headerRow: headerRowNumber });
          }}
        >
          <label className="flex flex-col gap-1 text-xs text-muted">
            Header is on row
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={HEADER_SCAN_ROWS}
              value={headerRow}
              onChange={(event) => setHeaderRow(event.target.value)}
              className="h-9 w-24 rounded-md border border-line-strong bg-surface px-2 text-sm text-ink"
            />
          </label>
          <Button type="submit" disabled={busy || !headerRowValid || headerRowNumber === preview.headerRow}>
            Re-read
          </Button>
          {preview.sheetNames && preview.sheetNames.length > 1 && (
            <label className="flex flex-col gap-1 text-xs text-muted">
              Sheet
              <select
                value={preview.sheetName ?? ""}
                disabled={busy}
                onChange={(event) => void onReread({ sheetName: event.target.value })}
                className="h-9 min-w-40 rounded-md border border-line-strong bg-surface px-2 text-sm text-ink"
              >
                {preview.sheetNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="basis-full text-xs text-muted sm:basis-auto sm:pb-2">
            Rows above the header (titles, notes) are ignored. Wrong row? Change it and re-read.
          </p>
        </form>
      </div>

      {mismatch && state.detected && (
        <Notice tone="warning" title="This file looks like a different report">
          Its columns match <strong>{state.detected.label}</strong>, but you chose {state.sourceLabel} · {state.reportLabel}. If that&apos;s
          a mistake, replace the file and pick the right report.
        </Notice>
      )}
      {state.duplicateFileOf && (
        <Notice tone="warning" title="This exact file was imported before">
          <strong>{state.duplicateFileOf.fileName}</strong> has identical contents and was imported on {formatWhen(state.duplicateFileOf.at, timeZone)}.
          Check that you mean to import it again.
        </Notice>
      )}
      {state.template && (
        <Notice tone="info" title="Using a saved mapping">
          Files with these exact column headers were imported before, so their mapping ({state.template.name}, version {state.template.version}) was
          applied. Change anything that&apos;s wrong.
        </Notice>
      )}

      {definition && draft ? (
        <div>
          <h3 className="text-sm font-semibold">Match the columns</h3>
          <ul className="mt-1 divide-y divide-line rounded-lg border border-line bg-surface px-4">
            {definition.fields.map((field) => (
              <FieldRow
                key={field.key}
                field={field}
                columns={preview.columns}
                mapping={draft}
                usedBy={usedBy}
                suggestion={state.suggestions.find((match) => match.field === field.key)}
                onField={(header) => edit({ ...draft, fields: { ...draft.fields, [field.key]: header } })}
                onOrder={(order) => edit({ ...draft, dateOrders: { ...draft.dateOrders, [field.key]: order } })}
              />
            ))}
          </ul>
        </div>
      ) : (
        <Notice tone="info" title="No importer for this report yet">
          There&apos;s nothing to map: every column is kept exactly as it appears in the file. After you check it, you can review the results and store
          it, but it won&apos;t feed a dashboard until an importer for {state.reportLabel} exists.
        </Notice>
      )}

      <div>
        <h3 className="mb-2 text-sm font-semibold">Preview</h3>
        <PreviewTable key={`${preview.headerRow}|${preview.sheetName ?? ""}`} preview={preview} />
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3">
        {missing.length > 0 && (
          <p className="flex items-center gap-1.5 text-xs text-ink-2">
            <TriangleAlert size={14} aria-hidden className="text-warning" />
            Still to map: {missing.map((field) => field.label).join(", ")}
          </p>
        )}
        <Button variant="primary" disabled={busy || missing.length > 0} onClick={() => void check()}>
          Check the file
          <ArrowRight size={16} aria-hidden />
        </Button>
      </div>
    </section>
  );
}

type FieldRowProps = {
  field: FieldInfo;
  columns: ColumnProfile[];
  mapping: StoredMapping;
  usedBy: Map<string, FieldInfo>;
  suggestion: ImportState["suggestions"][number] | undefined;
  onField: (header: string | null) => void;
  onOrder: (order: DateOrder) => void;
};

function FieldRow({ field, columns, mapping, usedBy, suggestion, onField, onOrder }: FieldRowProps) {
  const selectId = `map-${field.key}`;
  const header = mapping.fields[field.key] ?? null;
  const column = header ? columns.find((candidate) => candidate.header === header) : undefined;
  const isDate = field.type === "date" || field.type === "datetime";
  const incompatible = column && !typeCompatible(field.type, column.type);

  return (
    <li className="grid gap-x-6 gap-y-1.5 py-3.5 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)]">
      <div>
        <label htmlFor={selectId} className="text-sm font-medium">
          {field.label}
          {field.required && <span className="font-normal text-ink-2"> (required)</span>}
        </label>
        <p className="text-xs text-muted">{FIELD_TYPE_LABEL[field.type]}</p>
      </div>

      <div className="min-w-0">
        <select
          id={selectId}
          value={header ?? ""}
          onChange={(event) => onField(event.target.value === "" ? null : event.target.value)}
          className={selectClass}
        >
          <option value="">{field.required ? "Choose a column…" : "Not mapped"}</option>
          {columns.map((candidate) => {
            const owner = usedBy.get(candidate.header);
            const takenElsewhere = owner !== undefined && owner.key !== field.key;
            return (
              <option key={candidate.index} value={candidate.header} disabled={takenElsewhere}>
                {candidate.header} ({COLUMN_TYPE_LABEL[candidate.type]}){takenElsewhere ? ` — used for ${owner.label}` : ""}
              </option>
            );
          })}
        </select>

        {column ? (
          <div className="mt-1.5 flex flex-col gap-1 text-xs">
            {column.samples.length > 0 && <p className="truncate text-muted">e.g. {column.samples.slice(0, 3).join(" · ")}</p>}
            {suggestion?.header === header && (
              <p className="text-muted">Matched by name ({suggestion.confidence} confidence)</p>
            )}
            {incompatible && (
              <p className="flex items-start gap-1.5 text-ink-2">
                <TriangleAlert size={14} aria-hidden className="mt-px shrink-0 text-warning" />
                This column contains {CONTAINS[column.type]}, but {field.label} expects {EXPECTS[field.type]}. Rows that don&apos;t fit will be
                rejected.
              </p>
            )}
          </div>
        ) : (
          field.required && (
            <p className="mt-1.5 flex items-center gap-1.5 text-xs text-ink-2">
              <TriangleAlert size={14} aria-hidden className="shrink-0 text-warning" />
              Required. The file can&apos;t be checked until this is mapped.
            </p>
          )
        )}

        {isDate && column && (
          <div className="mt-2.5">
            <label className="flex flex-col gap-1 text-xs text-muted">
              Dates in this column are written as
              <select
                value={mapping.dateOrders[field.key] ?? "DMY"}
                onChange={(event) => onOrder(event.target.value as DateOrder)}
                className={selectClass}
              >
                {DATE_ORDERS.map((order) => (
                  <option key={order.value} value={order.value}>
                    {order.label}
                  </option>
                ))}
              </select>
            </label>
            {column.dateAmbiguous && (
              <p className="mt-1.5 flex items-start gap-1.5 text-xs text-ink-2">
                <TriangleAlert size={14} aria-hidden className="mt-px shrink-0 text-warning" />
                Dates like 01/09/2026 could be 1 September or 9 January. Day first is assumed; change it above if that&apos;s wrong.
              </p>
            )}
          </div>
        )}
      </div>
    </li>
  );
}
