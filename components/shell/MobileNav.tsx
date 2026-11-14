"use client";

import { Menu, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import type { PermissionKey } from "@/lib/access/permissions";
import { SidebarContent, type BrandSwitch } from "./Sidebar";

/** Hamburger plus slide-in drawer for screens below the desktop breakpoint. */
export function MobileNav({ brand, permissions, counts }: { brand: BrandSwitch; permissions: readonly PermissionKey[]; counts?: Readonly<Record<string, number>> }) {
  const pathname = usePathname();
  // Remember which page the drawer was opened on: navigating elsewhere closes it with no effect needed.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const open = openedOn === pathname;
  const setOpen = (value: boolean) => setOpenedOn(value ? pathname : null);
  const trigger = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLDivElement>(null);
  const drawerId = useId();

  useEffect(() => {
    if (!open) return;
    const button = trigger.current;
    const focusables = () => [...(drawer.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])') ?? [])].filter((el) => el.offsetParent !== null);
    // A drawer is a modal: focus goes into it, stays in it (Tab wraps), the page behind doesn't scroll, and closing hands focus back to the button.
    drawer.current?.querySelector<HTMLElement>('button[aria-label="Close navigation"]')?.focus();
    const scroll = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") return setOpenedOn(null);
      if (event.key !== "Tab") return;
      const items = focusables();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || !drawer.current?.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !drawer.current?.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = scroll;
      button?.focus();
    };
  }, [open]);

  return (
    <div className="lg:hidden">
      <button
        ref={trigger}
        type="button"
        aria-label="Open navigation"
        aria-expanded={open}
        aria-controls={open ? drawerId : undefined}
        onClick={() => setOpen(true)}
        className="flex size-11 items-center justify-center rounded-md border border-line text-ink-2 hover:bg-wash"
      >
        <Menu size={18} aria-hidden />
      </button>
      {open && (
        <div id={drawerId} className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} aria-hidden />
          <div ref={drawer} className="absolute inset-y-0 left-0 w-72 max-w-[85vw] overflow-y-auto overscroll-contain border-r border-line bg-surface shadow-xl">
            <div className="flex items-center justify-between px-3 pt-2">
              <span className="px-1 text-xs font-medium uppercase tracking-wide text-muted">Menu</span>
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setOpen(false)}
                className="flex size-11 items-center justify-center rounded-md text-ink-2 hover:bg-wash"
              >
                <X size={18} aria-hidden />
              </button>
            </div>
            <SidebarContent brand={brand} permissions={permissions} counts={counts} onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}
    </div>
  );
}
