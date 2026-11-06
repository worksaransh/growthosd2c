"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import type { PermissionKey } from "@/lib/access/permissions";
import { hrefWithFilters } from "@/lib/filter-links";
import { findGroupForPath, isGroup, visibleNav, type NavGroup, type NavLeaf } from "@/lib/nav";

const ROW = "flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm transition-colors";
const ROW_IDLE = "text-ink-2 hover:bg-wash hover:text-ink";
const ROW_ACTIVE = "bg-wash font-medium text-ink";

type LinkFor = (path: string) => string;

/** Marks a screen that is planned but not built yet. The visible "Soon" is short; the spoken version says what it means. */
function SoonPill() {
  return (
    <span className="ml-auto shrink-0 rounded-full border border-line px-1.5 py-px text-[10px] font-medium uppercase tracking-wide text-muted">
      <span aria-hidden>Soon</span>
      <span className="sr-only">, coming soon</span>
    </span>
  );
}

function LeafLink({
  item,
  active,
  linkFor,
  onNavigate,
}: {
  item: NavLeaf;
  active: boolean;
  linkFor: LinkFor;
  onNavigate?: () => void;
}) {
  const Icon = item.icon;
  return (
    <Link
      href={linkFor(item.path)}
      aria-current={active ? "page" : undefined}
      onClick={onNavigate}
      className={`${ROW} ${active ? ROW_ACTIVE : ROW_IDLE}`}
    >
      <Icon size={16} aria-hidden className="shrink-0" />
      {item.title}
      {item.soon && <SoonPill />}
    </Link>
  );
}

function Group({
  group,
  pathname,
  open,
  linkFor,
  onToggle,
  onNavigate,
}: {
  group: NavGroup;
  pathname: string;
  open: boolean;
  linkFor: LinkFor;
  onToggle: () => void;
  onNavigate?: () => void;
}) {
  const Icon = group.icon;
  const panelId = `nav-group-${group.title.toLowerCase()}`;
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className={`${ROW} ${ROW_IDLE}`}
      >
        <Icon size={16} aria-hidden className="shrink-0" />
        <span className="flex-1 text-left">{group.title}</span>
        <ChevronDown size={14} aria-hidden className={`shrink-0 transition-transform ${open ? "" : "-rotate-90"}`} />
      </button>
      {open && (
        <ul id={panelId} className="ml-[1.1rem] mt-0.5 flex flex-col gap-0.5 border-l border-line pl-2">
          {group.children.map((child) => {
            const active = pathname === child.path;
            return (
              <li key={child.path}>
                <Link
                  href={linkFor(child.path)}
                  aria-current={active ? "page" : undefined}
                  onClick={onNavigate}
                  className={`${ROW} ${active ? ROW_ACTIVE : ROW_IDLE}`}
                >
                  {child.title}
                  {child.soon && <SoonPill />}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

type SidebarContentProps = {
  businessName: string;
  /** What the signed-in person may open. Screens outside it aren't listed (pages check again on the server). */
  permissions: readonly PermissionKey[];
  onNavigate?: () => void;
};

export function SidebarContent({ businessName, permissions, onNavigate }: SidebarContentProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeGroup = findGroupForPath(pathname);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const nav = useMemo(() => visibleNav(new Set(permissions)), [permissions]);
  // Keep the chosen date range and comparison as you move between screens.
  const linkFor: LinkFor = (path) => hrefWithFilters(path, searchParams);

  return (
    <div className="flex flex-col">
      <div className="px-5 pb-4 pt-5">
        <p className="text-sm font-semibold leading-tight">{businessName}</p>
        <p className="mt-0.5 text-xs text-muted">Growth Command Center</p>
      </div>
      <nav aria-label="Main" className="flex flex-col gap-0.5 px-3 pb-6">
        {nav.map((item) =>
          isGroup(item) ? (
            <Group
              key={item.title}
              group={item}
              pathname={pathname}
              // The group holding the current page can't be collapsed out from under you.
              open={activeGroup?.title === item.title || (expanded[item.title] ?? false)}
              linkFor={linkFor}
              onToggle={() => setExpanded((value) => ({ ...value, [item.title]: !value[item.title] }))}
              onNavigate={onNavigate}
            />
          ) : (
            <LeafLink
              key={item.path}
              item={item}
              active={pathname === item.path}
              linkFor={linkFor}
              onNavigate={onNavigate}
            />
          ),
        )}
      </nav>
    </div>
  );
}
