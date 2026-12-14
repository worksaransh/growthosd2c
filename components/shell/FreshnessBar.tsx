import type { ReactNode } from "react";
import { freshnessLevel, sourceFreshness } from "@/lib/freshness/sources";

const formatDate = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const DOT = { fresh: "bg-emerald-500", stale: "bg-amber-500", none: "bg-line-strong" } as const;

/**
 * The one status strip under the header. It says in a line whether the data is current; opening it lists every source
 * with the date of its newest data. Anything else that needs to be seen on every screen (the two-step reminder) sits at
 * its right edge instead of stacking more bars above the page title.
 */
export async function FreshnessBar({ businessId, extra }: { businessId: string; extra?: ReactNode }) {
  const items = await sourceFreshness(businessId);
  const now = new Date();
  const levels = items.map((item) => ({ item, level: freshnessLevel(item, now) }));
  const stale = levels.filter((entry) => entry.level === "stale");
  const loaded = levels.filter((entry) => entry.level !== "none").length;
  const summary =
    stale.length > 0
      ? `${stale.map((entry) => entry.item.label).join(", ")} may be behind`
      : loaded === 0
        ? "No data loaded yet"
        : "All loaded data is current";
  return (
    <section aria-label="How recent each source's data is" className="flex items-center gap-3 border-b border-line bg-surface px-4 py-1 text-xs text-muted sm:px-6 lg:px-8">
      <details className="group min-w-0 flex-1">
        <summary className="flex cursor-pointer list-none items-center gap-2 rounded py-1 text-ink-2 marker:hidden hover:text-ink [&::-webkit-details-marker]:hidden">
          <span aria-hidden className={`size-2 shrink-0 rounded-full ${stale.length > 0 ? DOT.stale : loaded === 0 ? DOT.none : DOT.fresh}`} />
          <span className={stale.length > 0 ? "font-medium text-amber-700 dark:text-amber-400" : ""}>{summary}</span>
          <span className="text-muted group-open:hidden">· Details</span>
          <span className="hidden text-muted group-open:inline">· Hide</span>
        </summary>
        <ul className="flex flex-wrap gap-x-5 gap-y-1 pb-2 pt-1">
          {levels.map(({ item, level }) => (
            <li key={item.key} className="inline-flex items-center gap-1.5" title={level === "stale" ? `${item.label} hasn't had new data for more than ${item.staleAfterDays} days` : undefined}>
              <span aria-hidden className={`size-1.5 rounded-full ${DOT[level]}`} />
              {item.label}: <span className={level === "stale" ? "font-medium text-amber-700 dark:text-amber-400" : "text-ink-2"}>{item.latest ? formatDate(item.latest) : "none yet"}</span>
              {level === "stale" && <span className="sr-only"> (may be behind: refresh the report or connection)</span>}
            </li>
          ))}
        </ul>
      </details>
      {extra}
    </section>
  );
}
