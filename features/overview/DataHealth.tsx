import { BadgeCheck, CircleAlert, CircleMinus, Clock } from "lucide-react";
import Link from "next/link";
import { formatDay } from "@/features/imports/format";
import type { Freshness, FreshnessState } from "@/lib/dashboard/freshness";

export type HealthSource = { label: string; href: string; freshness: Freshness };

const STATE: Record<FreshnessState, { word: string; icon: typeof BadgeCheck; tone: string }> = {
  fresh: { word: "Fresh", icon: BadgeCheck, tone: "text-good-ink" },
  aging: { word: "Getting old", icon: Clock, tone: "text-ink-2" },
  old: { word: "Old", icon: CircleAlert, tone: "text-critical" },
  none: { word: "No data", icon: CircleMinus, tone: "text-muted" },
};

function ago(days: number | null): string {
  if (days === null) return "";
  return days === 0 ? "today" : days === 1 ? "1 day ago" : `${days} days ago`;
}

/** Whether the figures below can be trusted to be current: the last day each source covers, and how old that is. */
export function DataHealth({ sources, openAlerts, brandName }: { sources: HealthSource[]; openAlerts: number; brandName: string }) {
  return (
    <section aria-labelledby="health-title" className="mb-6 rounded-xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="health-title" className="text-sm font-semibold">
          Data health <span className="font-normal text-ink-2">for {brandName}</span>
        </h2>
        {openAlerts > 0 && (
          <Link href="/alerts" className="inline-flex items-center gap-1.5 rounded-full bg-wash px-2.5 py-1 text-xs font-medium text-accent hover:underline">
            <CircleAlert size={13} aria-hidden />
            {openAlerts} open alert{openAlerts === 1 ? "" : "s"}
          </Link>
        )}
      </div>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {sources.map((source) => {
          const state = STATE[source.freshness.state];
          const Icon = state.icon;
          return (
            <li key={source.label}>
              <Link href={source.href} className="flex h-full flex-col gap-0.5 rounded-lg border border-line px-3 py-2 text-sm hover:bg-wash">
                <span className="font-medium">{source.label}</span>
                <span className={`inline-flex items-center gap-1 text-xs font-medium ${state.tone}`}>
                  <Icon size={13} aria-hidden />
                  {state.word}
                </span>
                <span className="text-xs text-muted">{source.freshness.upTo ? `Up to ${formatDay(source.freshness.upTo)}, ${ago(source.freshness.daysOld)}` : "Nothing imported"}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-muted">Fresh is up to 2 days old, Getting old up to 7. Older data means the figures below may be missing the latest days.</p>
    </section>
  );
}
