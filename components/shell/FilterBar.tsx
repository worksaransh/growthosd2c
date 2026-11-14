"use client";

import { ArrowLeftRight, CalendarDays, Check, ChevronDown } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Popover } from "@/components/ui/Popover";
import {
  COMPARE_LABELS,
  COMPARE_PRESETS,
  FILTER_KEYS,
  RANGE_LABELS,
  RANGE_PRESETS,
  filtersToSearchParams,
  formatRange,
  filtersProblem,
  isIsoDate,
  MAX_RANGE_DAYS,
  parseFilters,
  rangeLength,
  resolveCompare,
  resolveFilters,
  resolveRange,
  todayInTimezone,
  type DateRange,
  type FixedComparePreset,
  type FixedRangePreset,
  type Filters,
} from "@/lib/date-range";
import { findModule, hidesFilters } from "@/lib/nav";
import { useFilterNavigation } from "./FilterNavigation";

const TRIGGER =
  "flex h-9 items-center gap-2 rounded-md border border-line bg-surface px-3 text-sm hover:bg-wash";
const ROW = "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-wash";

type Scope = { timezone: string; fyStartMonth: number };

function CheckSlot({ selected }: { selected: boolean }) {
  return <span className="flex w-4 shrink-0 justify-center">{selected && <Check size={16} strokeWidth={3} aria-hidden />}</span>;
}

function CustomRangeForm({ initial, onApply }: { initial: DateRange; onApply: (range: DateRange) => void }) {
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const valid = isIsoDate(from) && isIsoDate(to) && from <= to && rangeLength({ from, to }) <= MAX_RANGE_DAYS;
  const tooLong = isIsoDate(from) && isIsoDate(to) && from <= to && rangeLength({ from, to }) > MAX_RANGE_DAYS;
  const input = "h-8 min-w-0 flex-1 rounded-md border border-line bg-surface px-2 text-sm";

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <input type="date" aria-label="From date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className={input} />
        <input type="date" aria-label="To date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className={input} />
      </div>
      {tooLong && (
        <p role="alert" className="text-xs text-ink">
          That is longer than five years. Pick a shorter range.
        </p>
      )}
      <button
        type="button"
        disabled={!valid}
        onClick={() => onApply({ from, to })}
        className="h-8 rounded-md bg-ink px-3 text-sm font-medium text-page disabled:cursor-not-allowed disabled:opacity-40"
      >
        Apply
      </button>
    </div>
  );
}

function RangePanel({
  filters,
  scope,
  onChange,
  close,
}: {
  filters: Filters;
  scope: Scope;
  onChange: (next: Filters) => void;
  close: () => void;
}) {
  const today = todayInTimezone(scope.timezone);
  const current = filters.range;
  const customInitial = current.preset === "custom" ? current.range : resolveRange("last_30_days", today, scope.fyStartMonth);

  return (
    <div className="w-80">
      <ul>
        {RANGE_PRESETS.filter((preset): preset is FixedRangePreset => preset !== "custom").map((preset) => (
          <li key={preset}>
            <button
              type="button"
              aria-pressed={current.preset === preset}
              onClick={() => {
                onChange({ ...filters, range: { preset } });
                close();
              }}
              className={ROW}
            >
              <CheckSlot selected={current.preset === preset} />
              <span className="flex-1 text-left">{RANGE_LABELS[preset]}</span>
              <span className="text-xs text-muted">{formatRange(resolveRange(preset, today, scope.fyStartMonth))}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-1 border-t border-line p-2">
        <p className="mb-2 flex items-center gap-2 text-xs font-medium text-ink-2">
          <CheckSlot selected={current.preset === "custom"} />
          {RANGE_LABELS.custom}
        </p>
        <CustomRangeForm
          initial={customInitial}
          onApply={(range) => {
            onChange({ ...filters, range: { preset: "custom", range } });
            close();
          }}
        />
      </div>
    </div>
  );
}

function ComparePanel({
  filters,
  scope,
  onChange,
  close,
}: {
  filters: Filters;
  scope: Scope;
  onChange: (next: Filters) => void;
  close: () => void;
}) {
  const today = todayInTimezone(scope.timezone);
  const { range, compare } = resolveFilters(filters, today, scope.fyStartMonth);
  const current = filters.compare;

  return (
    <div className="w-80">
      <ul>
        {COMPARE_PRESETS.filter((preset): preset is FixedComparePreset => preset !== "custom").map((preset) => (
          <li key={preset}>
            <button
              type="button"
              aria-pressed={current.preset === preset}
              onClick={() => {
                onChange({ ...filters, compare: { preset } });
                close();
              }}
              className={ROW}
            >
              <CheckSlot selected={current.preset === preset} />
              <span className="flex-1 text-left">{COMPARE_LABELS[preset]}</span>
              <span className="text-xs text-muted">{formatRange(resolveCompare({ preset }, range))}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-1 border-t border-line p-2">
        <p className="mb-2 flex items-center gap-2 text-xs font-medium text-ink-2">
          <CheckSlot selected={current.preset === "custom"} />
          {COMPARE_LABELS.custom}
        </p>
        <CustomRangeForm
          initial={current.preset === "custom" ? current.range : compare}
          onApply={(customRange) => {
            onChange({ ...filters, compare: { preset: "custom", range: customRange } });
            close();
          }}
        />
      </div>
    </div>
  );
}

/** The global date-range and comparison controls. State lives in the URL, so views are shareable. */
export function FilterBar({ timezone, fyStartMonth }: Scope) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { navigate } = useFilterNavigation();

  if (hidesFilters(findModule(pathname))) return null;

  const filters = parseFilters(Object.fromEntries(searchParams.entries()));
  const problem = filtersProblem(Object.fromEntries(searchParams.entries()));
  const scope: Scope = { timezone, fyStartMonth };

  function apply(next: Filters) {
    const params = new URLSearchParams(searchParams.toString());
    FILTER_KEYS.forEach((key) => params.delete(key));
    filtersToSearchParams(next).forEach((value, key) => params.set(key, value));
    const query = params.toString();
    navigate(query ? `${pathname}?${query}` : pathname);
  }

  const rangeLabel = filters.range.preset === "custom" ? formatRange(filters.range.range) : RANGE_LABELS[filters.range.preset];
  const compareLabel =
    filters.compare.preset === "custom" ? formatRange(filters.compare.range) : COMPARE_LABELS[filters.compare.preset];

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Popover
        buttonClassName={TRIGGER}
        label={
          <>
            <CalendarDays size={16} aria-hidden className="text-ink-2" />
            <span className="sr-only">Date range: </span>
            {rangeLabel}
            <ChevronDown size={14} aria-hidden className="text-muted" />
          </>
        }
      >
        {(close) => <RangePanel filters={filters} scope={scope} onChange={apply} close={close} />}
      </Popover>
      <Popover
        buttonClassName={TRIGGER}
        label={
          <>
            <ArrowLeftRight size={16} aria-hidden className="text-ink-2" />
            <span className="sr-only">Compare to: </span>
            vs {compareLabel}
            <ChevronDown size={14} aria-hidden className="text-muted" />
          </>
        }
      >
        {(close) => <ComparePanel filters={filters} scope={scope} onChange={apply} close={close} />}
      </Popover>
      {problem && (
        <p role="alert" className="basis-full text-xs text-ink">
          {problem} The default range is shown instead.
        </p>
      )}
    </div>
  );
}
