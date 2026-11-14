"use client";

import { Check, ChevronsUpDown, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { switchBrandAction } from "@/app/(app)/actions";
import { Popover } from "@/components/ui/Popover";
import type { BrandRef } from "@/lib/access/brand";
import { BrandChip } from "./BrandChip";

type Props = {
  brands: BrandRef[];
  activeId: string;
  /** Owners get "Add a brand" in the list. */
  canAdd: boolean;
  /** Just the chip, for the top bar on a phone. */
  compact?: boolean;
};

const SHOW_FILTER_ABOVE = 7;

/**
 * Which brand the dashboard is showing, and the way to change it. Picking one makes every screen, download, alert and import that brand's, and
 * keeps you where you are (on the same screen, with the same dates). With one brand and no right to add another there is nothing to switch, so
 * it is just the name.
 */
export function BrandSwitcher({ brands, activeId, canAdd, compact = false }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [filter, setFilter] = useState("");
  const active = brands.find((brand) => brand.id === activeId) ?? brands[0];
  const sorted = [...brands].sort((a, b) => a.name.localeCompare(b.name));
  const shown = filter.trim() === "" ? sorted : sorted.filter((brand) => brand.name.toLowerCase().includes(filter.trim().toLowerCase()));

  function pick(id: string, close: () => void) {
    close();
    setFilter("");
    if (id === activeId) return;
    startTransition(async () => {
      const result = await switchBrandAction(id);
      if (!result.ok) return;
      // An import (or anything else named in the address) belongs to the brand you left: drop it and stay on the screen.
      const url = new URL(window.location.href);
      url.searchParams.delete("import");
      router.replace(`${url.pathname}${url.search}`);
      router.refresh();
    });
  }

  if (!active) return null;

  if (brands.length === 1 && !canAdd) {
    return compact ? (
      <BrandChip id={active.id} name={active.name} />
    ) : (
      <div className="flex items-center gap-2.5">
        <BrandChip id={active.id} name={active.name} />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold leading-tight">{active.name}</p>
          <p className="mt-0.5 text-xs text-muted">Growth Command Center</p>
        </div>
      </div>
    );
  }

  return (
    <Popover
      align="left"
      panelClassName={compact ? "w-72 max-w-[85vw]" : "w-56"}
      buttonClassName={`flex items-center gap-2.5 rounded-lg text-left hover:bg-wash ${compact ? "p-0.5" : "-mx-2 w-[calc(100%+1rem)] px-2 py-1.5"} ${pending ? "opacity-60" : ""}`}
      label={
        compact ? (
          <>
            <BrandChip id={active.id} name={active.name} />
            <span className="sr-only">Brand: {active.name}. Switch brand</span>
          </>
        ) : (
          <>
            <BrandChip id={active.id} name={active.name} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold leading-tight">{active.name}</span>
              <span className="mt-0.5 block text-xs text-muted">{pending ? "Switching…" : "Switch brand"}</span>
            </span>
            <ChevronsUpDown size={16} aria-hidden className="shrink-0 text-ink-2" />
          </>
        )
      }
    >
      {(close) => (
        <div role="group" aria-label="Your brands">
          {brands.length > SHOW_FILTER_ABOVE && (
            <input
              type="search"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              placeholder="Find a brand"
              aria-label="Find a brand"
              // Focused at once with a keyboard and mouse, but not on a touch screen, where it would open the on-screen keyboard over the list.
              autoFocus={typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches}
              className="mb-1 h-9 w-full rounded-md border border-line bg-surface px-2.5 text-sm"
            />
          )}
          <ul className="max-h-72 overflow-y-auto">
            {shown.map((brand) => (
              <li key={brand.id}>
                <button
                  type="button"
                  onClick={() => pick(brand.id, close)}
                  aria-current={brand.id === activeId ? "true" : undefined}
                  className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm hover:bg-wash"
                >
                  <BrandChip id={brand.id} name={brand.name} size="sm" />
                  <span className="min-w-0 flex-1 truncate">{brand.name}</span>
                  {brand.id === activeId && <Check size={16} aria-label="Current brand" className="shrink-0 text-ink-2" />}
                </button>
              </li>
            ))}
            {shown.length === 0 && <li className="px-2 py-2 text-sm text-ink-2">No brand matches.</li>}
          </ul>
          {canAdd && (
            <Link href="/settings/brands" onClick={close} className="mt-1 flex items-center gap-2.5 rounded-md border-t border-line px-2 py-2 text-sm text-ink-2 hover:bg-wash hover:text-ink">
              <Plus size={16} aria-hidden />
              Add a brand
            </Link>
          )}
        </div>
      )}
    </Popover>
  );
}
