"use client";

import { Search } from "lucide-react";
import { useMemo, useState } from "react";
import { formatInteger } from "@/lib/format";
import type { InferredType, Preview } from "@/lib/imports/types";

const TYPE_LABEL: Record<InferredType, string> = {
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

/** The first rows of the file, so the user can see that the columns were read the way they expect. */
export function PreviewTable({ preview }: { preview: Preview }) {
  const [query, setQuery] = useState("");

  const rows = useMemo(() => {
    const numbered = preview.rows.map((cells, index) => ({ cells, number: index + 1 }));
    const needle = query.trim().toLowerCase();
    return needle ? numbered.filter((row) => row.cells.some((cell) => cell.toLowerCase().includes(needle))) : numbered;
  }, [preview.rows, query]);

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted" aria-live="polite">
          {query.trim()
            ? `${formatInteger(rows.length)} of the first ${formatInteger(preview.rows.length)} rows match`
            : `The first ${formatInteger(preview.rows.length)} of ${formatInteger(preview.rowCount)} rows`}
        </p>
        <label className="relative">
          <span className="sr-only">Search the preview</span>
          <Search size={14} aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search these rows"
            className="h-8 w-52 rounded-md border border-line-strong bg-surface pl-8 pr-2 text-sm placeholder:text-muted"
          />
        </label>
      </div>

      <div
        role="region"
        aria-label="File preview"
        tabIndex={0}
        className="max-h-[26rem] overflow-auto rounded-lg border border-line bg-surface"
      >
        <table className="w-max min-w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-surface shadow-[0_1px_0_var(--line)]">
            <tr>
              <th scope="col" className="px-3 py-2 text-right font-normal text-muted">
                #
              </th>
              {preview.columns.map((column) => (
                <th key={column.index} scope="col" className="px-3 py-2 align-bottom font-medium">
                  <span className="block whitespace-nowrap">{column.header}</span>
                  <span className="block whitespace-nowrap font-normal text-muted">{TYPE_LABEL[column.type]}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={preview.columns.length + 1} className="px-3 py-6 text-center text-muted">
                  No rows match.
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.number} className="border-t border-line">
                  <td className="px-3 py-1.5 text-right tabular-nums text-muted">{row.number}</td>
                  {preview.columns.map((column) => {
                    const cell = row.cells[column.index] ?? "";
                    return (
                      <td key={column.index} title={cell} className="max-w-64 truncate px-3 py-1.5 whitespace-nowrap">
                        {cell}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
