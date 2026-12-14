import { BadgeCheck, CircleAlert, Clock } from "lucide-react";
import Link from "next/link";
import type { HealthSource } from "./DataHealth";

/** One line under the title: are the figures current, and is anything waiting for you. The detail is lower on the page, so the numbers come first. */
export function StatusStrip({ sources, attention, openAlerts }: { sources: HealthSource[]; attention: number; openAlerts: number }) {
  const old = sources.filter((s) => s.freshness.state === "old");
  const aging = sources.filter((s) => s.freshness.state === "aging");
  const stale = [...old, ...aging];
  const ok = stale.length === 0;
  const Icon = ok ? BadgeCheck : old.length ? CircleAlert : Clock;
  const tone = ok ? "text-good-ink" : old.length ? "text-critical" : "text-ink-2";
  return (
    <div className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
      <span className={`inline-flex items-center gap-1.5 font-medium ${tone}`}>
        <Icon size={16} aria-hidden />
        {ok ? "All data is up to date" : `Behind: ${stale.map((s) => s.label.replace(/ (orders|ads|shipments|payments)$/i, "")).join(", ")}`}
      </span>
      {attention > 0 && (
        <a href="#attention" className="underline underline-offset-2">
          {attention} thing{attention === 1 ? "" : "s"} to look at
        </a>
      )}
      {openAlerts > 0 && (
        <Link href="/alerts" className="underline underline-offset-2">
          {openAlerts} open alert{openAlerts === 1 ? "" : "s"}
        </Link>
      )}
    </div>
  );
}
