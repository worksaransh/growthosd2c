import { freshnessLevel, sourceFreshness } from "@/lib/freshness/sources";

const formatDate = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const DOT = { fresh: "bg-emerald-500", stale: "bg-amber-500", none: "bg-line" } as const;

/** A thin strip under the header: each source and the date of its newest data, amber when it is older than it should be. */
export async function FreshnessBar({ businessId }: { businessId: string }) {
  const items = await sourceFreshness(businessId);
  const now = new Date();
  const stale = items.filter((i) => freshnessLevel(i, now) === "stale").map((i) => i.label);
  return (
    <section aria-label="How recent each source's data is" className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line bg-surface px-4 py-1.5 text-xs text-muted">
      <span className="font-medium text-ink-2">Data up to</span>
      {items.map((i) => {
        const level = freshnessLevel(i, now);
        return (
          <span key={i.key} className="inline-flex items-center gap-1.5" title={level === "stale" ? `${i.label} hasn't had new data for more than ${i.staleAfterDays} days` : undefined}>
            <span aria-hidden className={`size-1.5 rounded-full ${DOT[level]}`} />
            {i.label}: <span className={level === "stale" ? "font-medium text-amber-700" : "text-ink-2"}>{i.latest ? formatDate(i.latest) : "none yet"}</span>
          </span>
        );
      })}
      {stale.length > 0 && <span className="ml-auto text-amber-700">{stale.join(", ")} may be behind: refresh the report or connection.</span>}
    </section>
  );
}
