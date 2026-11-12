"use client";

import { Menu, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { PermissionKey } from "@/lib/access/permissions";
import { SidebarContent } from "./Sidebar";

/** Hamburger plus slide-in drawer for screens below the desktop breakpoint. */
export function MobileNav({ businessName, permissions, counts }: { businessName: string; permissions: readonly PermissionKey[]; counts?: Readonly<Record<string, number>> }) {
  const pathname = usePathname();
  // Remember which page the drawer was opened on: navigating elsewhere closes it with no effect needed.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const open = openedOn === pathname;
  const setOpen = (value: boolean) => setOpenedOn(value ? pathname : null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => event.key === "Escape" && setOpenedOn(null);
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <div className="lg:hidden">
      <button
        type="button"
        aria-label="Open navigation"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="flex size-9 items-center justify-center rounded-md border border-line text-ink-2 hover:bg-wash"
      >
        <Menu size={18} aria-hidden />
      </button>
      {open && (
        <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} aria-hidden />
          <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] overflow-y-auto border-r border-line bg-surface shadow-xl">
            <button
              type="button"
              aria-label="Close navigation"
              onClick={() => setOpen(false)}
              className="absolute right-3 top-3 flex size-8 items-center justify-center rounded-md text-ink-2 hover:bg-wash"
            >
              <X size={18} aria-hidden />
            </button>
            <SidebarContent businessName={businessName} permissions={permissions} counts={counts} onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}
    </div>
  );
}
