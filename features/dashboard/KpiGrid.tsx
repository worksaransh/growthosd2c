import { KpiCard } from "@/components/ui/KpiCard";
import type { KpiItem } from "@/lib/metrics/kpis";

/** A row of KPI tiles, each with its change against the comparison period and the trust label for its figure. */
export function KpiGrid({ items, compareLabel, comparable = true }: { items: KpiItem[]; compareLabel: string; /** False for figures that are a count as of a day, which are never set against another period. */ comparable?: boolean }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(13.5rem,1fr))] gap-3">
      {items.map((item) => (
        <KpiCard
          key={item.key}
          label={item.label}
          href={item.href}
          unit={item.unit}
          polarity={item.polarity}
          status={item.value === null ? "missing" : item.status}
          value={item.value}
          previous={item.previous}
          compareLabel={compareLabel}
          reason={item.reason}
          noComparison={!comparable}
        />
      ))}
    </div>
  );
}
