"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import type { PermissionKey } from "@/lib/access/permissions";
import { hrefWithFilters } from "@/lib/filter-links";
import { CALL_DESK_PATHS, childBlocks, collapseCallDesk, findGroupForPath, isGroup, sectionedNav, visibleNav, type AppModule, type NavGroup, type NavLeaf } from "@/lib/nav";
import { BrandSwitcher } from "@/features/brands/BrandSwitcher";
import type { BrandRef } from "@/lib/access/brand";

// Rows are 44px tall on a phone (the drawer), where a thumb is the pointer, and compact on a desktop.
const ROW = "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-3 text-sm transition-colors lg:py-1.5";
const ROW_IDLE = "text-ink-2 hover:bg-wash hover:text-ink";
const ROW_ACTIVE = "bg-wash font-semibold text-accent";

type LinkFor = (path: string) => string;
type Counts = Readonly<Record<string, number>>;

/** Marks a screen that is planned but not built yet. The visible "Soon" is short; the spoken version says what it means. */
function SoonPill() {
  return (
    <span className="ml-auto shrink-0 rounded-full border border-line px-1.5 py-px text-[10px] font-medium uppercase tracking-wide text-muted">
      <span aria-hidden>Soon</span>
      <span className="sr-only">, coming soon</span>
    </span>
  );
}

/** How many things on a screen need attention, shown beside its name. */
function CountPill({ count }: { count: number }) {
  return (
    <span className="ml-auto shrink-0 rounded-full bg-accent px-1.5 py-px text-[10px] font-semibold leading-4 text-on-accent">
      <span aria-hidden>{count > 99 ? "99+" : count}</span>
      <span className="sr-only">, {count} need attention</span>
    </span>
  );
}

function LeafLink({
  item,
  active,
  linkFor,
  count,
  onNavigate,
}: {
  item: NavLeaf;
  active: boolean;
  linkFor: LinkFor;
  count?: number;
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
      {!item.soon && count ? <CountPill count={count} /> : null}
    </Link>
  );
}

function ChildLink({ child, active, linkFor, count, onNavigate }: { child: AppModule; active: boolean; linkFor: LinkFor; count?: number; onNavigate?: () => void }) {
  return (
    <li>
      <Link
        href={linkFor(child.path)}
        aria-current={active ? "page" : undefined}
        onClick={onNavigate}
        className={`${ROW} ${active ? ROW_ACTIVE : ROW_IDLE}`}
      >
        {child.title}
        {child.soon && <SoonPill />}
        {!child.soon && count ? <CountPill count={count} /> : null}
      </Link>
    </li>
  );
}

function Group({
  group,
  pathname,
  open,
  linkFor,
  counts,
  onToggle,
  onNavigate,
}: {
  group: NavGroup;
  pathname: string;
  open: boolean;
  linkFor: LinkFor;
  counts: Counts;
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
        <div id={panelId} className="ml-[1.1rem] mt-0.5 flex flex-col gap-0.5 border-l border-line pl-2">
          {childBlocks(group).map((block, index) => (
            <div key={block.label ?? index} role="group" aria-label={block.label}>
              {block.label && (
                <p aria-hidden className="px-2.5 pb-0.5 pt-2 text-[11px] font-medium text-muted">
                  {block.label}
                </p>
              )}
              <ul className="flex flex-col gap-0.5">
                {block.children.map((child) => (
                  <ChildLink key={child.path} child={child} active={pathname === child.path} linkFor={linkFor} count={counts[child.path]} onNavigate={onNavigate} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** The brands the person may open, which one is open, and whether they may add another. */
export type BrandSwitch = { brands: BrandRef[]; activeId: string; canAdd: boolean };

type SidebarContentProps = {
  brand: BrandSwitch;
  /** What the signed-in person may open. Screens outside it aren't listed (pages check again on the server). */
  permissions: readonly PermissionKey[];
  /** How many things need attention on a screen, by its path (the open alerts beside Alerts). Zero or absent shows nothing. */
  counts?: Counts;
  onNavigate?: () => void;
};

export function SidebarContent({ brand, permissions, counts = {}, onNavigate }: SidebarContentProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeGroup = findGroupForPath(pathname);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const nav = useMemo(() => visibleNav(new Set(permissions)), [permissions]);
  // Keep the chosen date range and comparison as you move between screens.
  const sections = useMemo(() => collapseCallDesk(sectionedNav(nav)), [nav]);
  const linkFor: LinkFor = (path) => hrefWithFilters(path, searchParams);

  return (
    <div className="flex flex-col">
      <div className="px-5 pb-4 pt-5">
        <BrandSwitcher brands={brand.brands} activeId={brand.activeId} canAdd={brand.canAdd} />
      </div>
      <nav aria-label="Main" className="flex flex-col gap-0.5 px-3 pb-6">
        {sections.map((section, index) => (
          <div key={section.label} role="group" aria-label={section.label} className={index === 0 ? "" : "mt-3"}>
            <p aria-hidden className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted">
              {section.label}
            </p>
            <div className="flex flex-col gap-0.5">
              {section.items.map((item) =>
                isGroup(item) ? (
                  <Group
                    key={item.title}
                    group={item}
                    pathname={pathname}
                    // The group holding the current page can't be collapsed out from under you.
                    open={activeGroup?.title === item.title || (expanded[item.title] ?? false)}
                    linkFor={linkFor}
                    counts={counts}
                    onToggle={() => setExpanded((value) => ({ ...value, [item.title]: !value[item.title] }))}
                    onNavigate={onNavigate}
                  />
                ) : (
                  <LeafLink
                    key={item.path}
                    item={item}
                    active={item.title === "Call desk" ? (CALL_DESK_PATHS as readonly string[]).includes(pathname) : pathname === item.path}
                    linkFor={linkFor}
                    count={counts[item.path]}
                    onNavigate={onNavigate}
                  />
                ),
              )}
            </div>
          </div>
        ))}
      </nav>
    </div>
  );
}
