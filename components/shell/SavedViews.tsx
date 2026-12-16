"use client";

import { Bookmark, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";
import { Popover } from "@/components/ui/Popover";
import { addView, parseViews, removeView, storageKey, viewHref, type SavedView } from "@/lib/saved-views";

const EVENT = "d2c:views";
const subscribe = (notify: () => void) => {
  window.addEventListener(EVENT, notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener(EVENT, notify);
    window.removeEventListener("storage", notify);
  };
};

function write(brandId: string, views: SavedView[]) {
  window.localStorage.setItem(storageKey(brandId), JSON.stringify(views));
  window.dispatchEvent(new Event(EVENT));
}

/** Keeps the way a screen is set up (date range, comparison, tab) under a name, in this browser, for this brand. */
export function SavedViews({ brandId }: { brandId: string }) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const raw = useSyncExternalStore(subscribe, () => window.localStorage.getItem(storageKey(brandId)), () => null);
  const all = useMemo(() => parseViews(raw), [raw]);
  const here = all.filter((view) => view.path === pathname);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  function save(event: React.FormEvent) {
    event.preventDefault();
    const result = addView(all, { name, path: pathname, search }, crypto.randomUUID());
    if (result.error) return setError(result.error);
    write(brandId, result.views);
    setName("");
    setError(null);
  }

  return (
    <Popover
      align="right"
      panelClassName="w-72 p-3"
      buttonClassName="flex items-center gap-1.5 rounded-lg border border-line-strong bg-page px-2.5 py-1.5 text-sm text-muted hover:text-ink"
      label={
        <>
          <Bookmark size={15} aria-hidden />
          <span className="hidden sm:inline">Views</span>
          {here.length > 0 && <span className="rounded-full bg-wash px-1.5 text-[11px] text-ink-2">{here.length}</span>}
          <span className="sr-only">Saved views for this screen</span>
        </>
      }
    >
      {(close) => (
        <div className="flex flex-col gap-3">
          <p className="text-xs text-ink-2">Save this screen with its date range, comparison and tab. Views stay in this browser.</p>
          {here.length > 0 && (
            <ul className="flex flex-col gap-0.5">
              {here.map((view) => (
                <li key={view.id} className="flex items-center gap-1">
                  <Link href={viewHref(view)} onClick={close} className="min-w-0 flex-1 truncate rounded-md px-2 py-1.5 text-sm hover:bg-wash">
                    {view.name}
                  </Link>
                  <button type="button" aria-label={`Remove the view ${view.name}`} onClick={() => write(brandId, removeView(all, view.id))} className="rounded p-1 text-muted hover:bg-wash hover:text-ink">
                    <X size={14} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form onSubmit={save} className="flex flex-col gap-1.5">
            <label htmlFor="view-name" className="text-xs font-medium">Save the current view as</label>
            <div className="flex gap-2">
              <input id="view-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="e.g. Last 7 days vs before" autoComplete="off" className="min-w-0 flex-1 rounded-md border border-line-strong bg-page px-2 py-1.5 text-sm" />
              <button type="submit" className="rounded-md bg-ink px-3 py-1.5 text-sm font-medium text-page hover:opacity-90">Save</button>
            </div>
            {error && <p role="alert" className="text-xs text-critical">{error}</p>}
          </form>
        </div>
      )}
    </Popover>
  );
}
