"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useMemo } from "react";
import type { PermissionKey } from "@/lib/access/permissions";
import { hrefWithFilters } from "@/lib/filter-links";
import { siblingTabs, visibleNav } from "@/lib/nav";

/**
 * The screens that belong together (the Paid ads screens, the Returns and RTO screens...) as one tab strip above the page, so moving
 * between them is a click, not a trip through the menu. Same screens and addresses as the sidebar; only screens the person may open.
 */
export function ModuleTabs({ permissions }: { permissions: readonly PermissionKey[] }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const nav = useMemo(() => visibleNav(new Set(permissions)), [permissions]);
  const tabs = siblingTabs(nav, pathname);
  if (!tabs) return null;
  return (
    <nav aria-label={tabs.label} className="mb-5 -mt-2 flex flex-wrap items-center gap-1 border-b border-line">
      <span className="mr-2 pb-2 text-xs font-medium text-muted">{tabs.label}</span>
      {tabs.items.map((tab) => {
        const active = tab.path === pathname;
        return (
          <Link
            key={tab.path}
            href={hrefWithFilters(tab.path, searchParams)}
            aria-current={active ? "page" : undefined}
            className={`-mb-px border-b-2 px-2.5 pb-2 pt-1 text-sm transition-colors ${active ? "border-accent font-semibold text-accent" : "border-transparent text-ink-2 hover:text-ink"}`}
          >
            {tab.title}
          </Link>
        );
      })}
    </nav>
  );
}
