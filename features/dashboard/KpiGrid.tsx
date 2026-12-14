import { KpiCard } from "@/components/ui/KpiCard";
import { kpiGridClass } from "@/lib/kpi-grid";
import type { KpiItem } from "@/lib/metrics/kpis";

/** A row of KPI tiles, each with its change against the comparison period and the trust label for its figure. */
export function KpiGrid({ items, compareLabel, comparable = true }: { items: KpiItem[]; compareLabel: string; /** False for figures that are a count as of a day, which are never set against another period. */ comparable?: boolean }) {
  return (
    <div className={kpiGridClass(items.length)}>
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
