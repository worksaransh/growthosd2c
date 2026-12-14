"use client";

import { Columns3 } from "lucide-react";
import { usePathname } from "next/navigation";
import { useMemo, useSyncExternalStore } from "react";
import { Popover } from "@/components/ui/Popover";
import { hideCss, parseHidden, storageKey, toggleColumn } from "@/lib/column-prefs";

const EVENT = "d2c:cols";
const subscribe = (notify: () => void) => {
  window.addEventListener(EVENT, notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener(EVENT, notify);
    window.removeEventListener("storage", notify);
  };
};

/** Lets a person switch table columns off, in this browser. The table stays as the server drew it; a style rule hides what was switched off. */
export function ColumnChooser({ tableId, columns }: { tableId: string; columns: { key: string; header: string }[] }) {
  const path = usePathname();
  const key = storageKey(path, tableId);
  const raw = useSyncExternalStore(subscribe, () => window.localStorage.getItem(key), () => null);
  const keys = useMemo(() => columns.map((c) => c.key), [columns]);
  const hidden = useMemo(() => parseHidden(raw, keys), [raw, keys]);

  const save = (next: string[]) => {
    if (next.length === 0) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(next));
    window.dispatchEvent(new Event(EVENT));
  };

  return (
    <div className="flex justify-end">
      <style>{hideCss(tableId, hidden)}</style>
      <Popover
        align="right"
        panelClassName="w-60 p-2"
        buttonClassName="flex items-center gap-1.5 rounded-lg border border-line-strong bg-page px-2.5 py-1 text-xs text-muted hover:text-ink"
        label={
          <>
            <Columns3 size={14} aria-hidden />
            Columns{hidden.length > 0 ? ` (${columns.length - hidden.length} of ${columns.length})` : ""}
          </>
        }
      >
        {() => (
          <fieldset className="flex flex-col gap-0.5">
            <legend className="px-2 pb-1 text-xs text-ink-2">Show these columns. Kept in this browser.</legend>
            {columns.map((column) => (
              <label key={column.key} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-wash">
                <input type="checkbox" checked={!hidden.includes(column.key)} onChange={() => save(toggleColumn(hidden, column.key, keys))} className="size-4 accent-[var(--accent)]" />
                {column.header}
              </label>
            ))}
            {hidden.length > 0 && (
              <button type="button" onClick={() => save([])} className="mt-1 rounded-md px-2 py-1.5 text-left text-sm underline underline-offset-2 hover:bg-wash">
                Show all
              </button>
            )}
          </fieldset>
        )}
      </Popover>
    </div>
  );
}
