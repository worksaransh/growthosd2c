"use client";

import { Search, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { PermissionKey } from "@/lib/access/permissions";
import { isGroup, visibleNav } from "@/lib/nav";
import { actionMatches, actionsFor } from "@/lib/palette-actions";

type Entry = { path: string; title: string; group?: string; description: string };

function entriesFor(permissions: readonly PermissionKey[]): Entry[] {
  return visibleNav(new Set(permissions)).flatMap((item): Entry[] =>
    isGroup(item) ? item.children.map((c) => ({ path: c.path, title: c.title, group: item.title, description: c.description })) : [{ path: item.path, title: item.title, description: item.description }],
  );
}

/** Whether every word the person typed appears in the screen's name, group or description. */
export function matches(entry: Entry, query: string): boolean {
  const hay = `${entry.title} ${entry.group ?? ""} ${entry.description}`.toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((word) => hay.includes(word));
}

/**
 * Ctrl/Cmd+K opens a box to jump to any screen the person can open. Anything typed that isn't a screen can be sent to Ask, so one box
 * serves for both finding a screen and asking a question.
 */
export function CommandPalette({ permissions, canAsk }: { permissions: readonly PermissionKey[]; canAsk: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const all = useMemo(() => entriesFor(permissions), [permissions]);
  const actions = useMemo(() => actionsFor(permissions), [permissions]);
  // Actions come first once something is typed (or the top few before), then screens.
  const foundActions = useMemo(() => (query.trim() ? actions.filter((a) => actionMatches(a, query)) : actions.slice(0, 3)).slice(0, 4), [actions, query]);
  const foundScreens = useMemo(() => (query.trim() ? all.filter((e) => matches(e, query)) : all).slice(0, 8), [all, query]);
  const found: Entry[] = useMemo(
    () => [...foundActions.map((a) => ({ path: a.path, title: a.title, group: "Action", description: a.hint })), ...foundScreens],
    [foundActions, foundScreens],
  );
  const askRow = canAsk && query.trim().length > 0;
  const rows = found.length + (askRow ? 1 : 0);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
        setQuery("");
        setActive(0);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  function go(index: number) {
    const entry = found[index];
    setOpen(false);
    if (entry) router.push(entry.path);
    else if (askRow) router.push(`/ask?q=${encodeURIComponent(query.trim())}`);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Escape") setOpen(false);
    else if (event.key === "ArrowDown") { event.preventDefault(); setActive((i) => Math.min(i + 1, rows - 1)); }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (event.key === "Enter" && rows > 0) { event.preventDefault(); go(active); }
  }

  return (
    <>
      <button type="button" onClick={() => { setOpen(true); setQuery(""); setActive(0); }} aria-label="Search screens or ask a question"
        className="flex items-center gap-2 rounded-lg border border-line-strong bg-page px-3 py-1.5 text-sm text-muted hover:text-ink">
        <Search size={15} aria-hidden />
        <span className="hidden sm:inline">Search or ask</span>
        <kbd className="hidden rounded border border-line-strong px-1 text-[11px] sm:inline">Ctrl K</kbd>
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-[12vh]" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div role="dialog" aria-modal="true" aria-label="Search screens or ask a question" className="w-full max-w-xl overflow-hidden rounded-lg border border-line-strong bg-surface shadow-xl" onKeyDown={onKeyDown}>
            <div className="flex items-center gap-2 border-b border-line px-3">
              <Search size={16} className="text-muted" aria-hidden />
              <input ref={input} value={query} onChange={(e) => { setQuery(e.target.value); setActive(0); }} role="combobox" aria-expanded="true" aria-controls={listId} aria-activedescendant={`${listId}-${active}`}
                placeholder="Jump to a screen, or type a question" className="w-full bg-transparent py-3 text-sm outline-none" />
            </div>
            <ul id={listId} role="listbox" className="max-h-80 overflow-y-auto p-1">
              {found.map((e, i) => (
                <li key={`${e.group ?? ""}:${e.path}`} id={`${listId}-${i}`} role="option" aria-selected={i === active} onMouseEnter={() => setActive(i)} onClick={() => go(i)}
                  className={`cursor-pointer rounded-md px-3 py-2 ${i === active ? "bg-wash" : ""}`}>
                  <p className="text-sm font-medium">{e.title}{e.group && <span className="ml-2 text-xs font-normal text-muted">{e.group}</span>}</p>
                  <p className="truncate text-xs text-ink-2">{e.description}</p>
                </li>
              ))}
              {askRow && (
                <li id={`${listId}-${found.length}`} role="option" aria-selected={active === found.length} onMouseEnter={() => setActive(found.length)} onClick={() => go(found.length)}
                  className={`flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm ${active === found.length ? "bg-wash" : ""}`}>
                  <Sparkles size={15} aria-hidden /> Ask: <span className="truncate font-medium">{query.trim()}</span>
                </li>
              )}
              {rows === 0 && <li className="px-3 py-6 text-center text-sm text-muted">Nothing matches.</li>}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
