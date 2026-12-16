import { BadgeCheck, CircleAlert, CircleMinus, Clock } from "lucide-react";
import Link from "next/link";
import { SourceLogo } from "@/components/brand/SourceLogo";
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
export function DataHealth({ sources, brandName }: { sources: HealthSource[]; brandName: string }) {
  return (
    <section aria-labelledby="health-title" className="rounded-xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="health-title" className="text-sm font-semibold">
          Data health <span className="font-normal text-ink-2">for {brandName}</span>
        </h2>
      </div>
      <ul className="mt-3 divide-y divide-line">
        {sources.map((source) => {
          const state = STATE[source.freshness.state];
          const Icon = state.icon;
          return (
            <li key={source.label}>
              <Link href={source.href} className="flex items-center justify-between gap-3 py-2 text-sm hover:bg-wash">
                <span className="flex items-center gap-2.5 font-medium"><SourceLogo source={source.label} size={24} />{source.label}</span>
                <span className="flex items-center gap-3 text-xs">
                  <span className="hidden text-muted sm:inline">{source.freshness.upTo ? `Up to ${formatDay(source.freshness.upTo)}${source.freshness.daysOld ? `, ${ago(source.freshness.daysOld)}` : ""}` : "Nothing imported"}</span>
                  <span className={`inline-flex items-center gap-1 font-medium ${state.tone}`}>
                    <Icon size={13} aria-hidden />
                    {state.word}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-muted">Fresh is up to 2 days old, getting old up to 7.</p>
    </section>
  );
}
