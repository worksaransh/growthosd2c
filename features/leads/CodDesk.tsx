"use client";

import { useEffect, useState } from "react";
import { CodCallForm } from "./CodCallForm";

/** One order as the desk shows it. Text is formatted on the server so the browser never needs the date or money helpers. */
export type DeskRow = {
  id: string;
  orderNumber: string;
  name: string | null;
  phone: string | null;
  /** Shown when there is no phone: why not. */
  noPhoneReason: string;
  totalText: string;
  placedText: string;
  where: string;
  riskPercent: number | null;
  riskText: string;
  statusText: string | null;
  followUpText: string | null;
  note: string | null;
};

const phoneText = (p: string) => `+91 ${p.slice(0, 5)} ${p.slice(5)}`;
const riskTone = (p: number | null) => (p === null ? "text-ink-2" : p >= 35 ? "text-critical" : p >= 20 ? "text-warning" : "text-ink-2");

/**
 * The queue on the left, the open order on the right. After an answer is saved the next order opens, so a run of calls
 * is "choose answer, save" with no scrolling. J and K (or the arrow keys) move through the queue.
 */
export function CodDesk({ rows, canLog }: { rows: DeskRow[]; canLog: boolean }) {
  // The chosen order and its place in the queue. When a saved order leaves the list, the same place now holds the next one.
  const [choice, setChoice] = useState<{ id: string | null; place: number }>({ id: null, place: 0 });
  const found = rows.findIndex((row) => row.id === choice.id);
  const index = found >= 0 ? found : Math.min(choice.place, rows.length - 1);
  const current = rows[index];

  const choose = (position: number) => {
    const row = rows[Math.min(rows.length - 1, Math.max(0, position))];
    if (row) setChoice({ id: row.id, place: Math.min(rows.length - 1, Math.max(0, position)) });
  };
  const move = (by: number) => choose(index + by);

  // J and K work wherever the focus is, except while typing in a field.
  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      const target = event.target as HTMLElement;
      if (["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName) || target.isContentEditable || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "j" || event.key === "J") move(1);
      else if (event.key === "k" || event.key === "K") move(-1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!current) return null;
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(17rem,22rem)_1fr]">
      <ul aria-label="Orders to call, riskiest first. Press J or K to move." className="flex max-h-[70vh] flex-col overflow-y-auto rounded-lg border border-line bg-surface">
        {rows.map((row, position) => {
          const active = row.id === current.id;
          return (
            <li key={row.id} className="border-b border-line last:border-b-0">
              <button
                type="button"
                aria-current={active ? "true" : undefined}
                onClick={() => choose(position)}
                className={`flex w-full flex-col gap-0.5 px-3 py-2.5 text-left transition-colors ${active ? "bg-wash" : "hover:bg-wash"}`}
              >
                <span className="flex items-baseline justify-between gap-2">
                  <span className={`truncate text-sm ${active ? "font-semibold text-accent" : "font-medium"}`}>
                    {row.orderNumber.startsWith("#") ? row.orderNumber : `#${row.orderNumber}`}
                    {row.name ? ` · ${row.name}` : ""}
                  </span>
                  <span className="shrink-0 text-sm tabular-nums">{row.totalText}</span>
                </span>
                <span className="flex items-baseline justify-between gap-2 text-xs">
                  <span className={`font-medium ${riskTone(row.riskPercent)}`}>{row.riskPercent === null ? "No risk score" : `${row.riskPercent}% may return`}</span>
                  <span className="truncate text-muted">{row.where}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <section aria-label={`Order ${current.orderNumber}`} className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4 lg:sticky lg:top-20 lg:self-start">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <div className="min-w-0">
            <h2 className="text-base font-semibold">
              Order {current.orderNumber}
              {current.name ? ` · ${current.name}` : ""}
            </h2>
            {current.phone ? (
              <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm">
                <a href={`tel:+91${current.phone}`} className="text-base font-medium underline">{phoneText(current.phone)}</a>
                <a href={`https://wa.me/91${current.phone}`} target="_blank" rel="noreferrer" className="text-ink-2 underline">WhatsApp</a>
              </p>
            ) : (
              <p className="mt-1 text-sm text-ink-2">{current.noPhoneReason}</p>
            )}
          </div>
          <div className="text-right text-sm">
            <p className="text-base font-semibold tabular-nums">{current.totalText}</p>
            <p className="text-xs text-ink-2">Ordered {current.placedText}</p>
            {current.where && <p className="text-xs text-ink-2">{current.where}</p>}
          </div>
        </div>
        <p className={`text-sm font-medium ${riskTone(current.riskPercent)}`}>{current.riskText}</p>
        {(current.statusText || current.followUpText) && (
          <p className="flex flex-wrap gap-x-4 text-xs text-ink-2">
            {current.statusText && <span>{current.statusText}</span>}
            {current.followUpText && <span className="font-medium text-ink">{current.followUpText}</span>}
          </p>
        )}
        {current.note && <p className="rounded-md bg-wash px-3 py-2 text-sm">{current.note}</p>}
        {canLog ? (
          <CodCallForm key={current.id} orderId={current.id} orderNumber={current.orderNumber} initialNote={current.note} onSaved={() => move(1)} />
        ) : (
          <p className="text-xs text-ink-2">This list is read-only here.</p>
        )}
        <p className="text-xs text-muted">Keys: 1 to 6 pick an answer, J and K move between orders.</p>
      </section>
    </div>
  );
}
