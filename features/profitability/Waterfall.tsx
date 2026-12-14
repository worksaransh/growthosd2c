import { formatInr } from "@/lib/format";
import type { Waterfall as WaterfallData } from "@/lib/metrics/waterfall";

/** Where the money goes, from revenue kept to profit. Drawn from the same lines as the table below; each bar is also written out as text. */
export function Waterfall({ data, title }: { data: WaterfallData; title: string }) {
  const span = data.max - data.min || 1;
  const left = (v: number) => ((v - data.min) / span) * 100;
  return (
    <figure className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
      <figcaption className="text-sm font-medium">{title}</figcaption>
      <ol className="flex flex-col gap-1.5">
        {data.steps.map((step) => {
          const a = Math.min(step.from, step.to);
          const b = Math.max(step.from, step.to);
          const negative = step.type === "total" && step.value < 0;
          return (
            <li key={step.key} className="grid grid-cols-[8rem_1fr_6.5rem] items-center gap-3 text-sm sm:grid-cols-[12rem_1fr_7rem]">
              <span title={step.label} className={`truncate ${step.type === "total" ? "font-medium" : "text-ink-2"}`}>{step.label}</span>
              <span className="relative h-5" aria-hidden>
                <span
                  className={`absolute top-0.5 h-4 rounded-sm ${step.type === "total" ? (negative ? "bg-critical" : "bg-accent") : "bg-line-strong"}`}
                  style={{ left: `${left(a)}%`, width: `${Math.max(left(b) - left(a), 0.6)}%` }}
                />
              </span>
              <span className={`text-right tabular-nums ${step.type === "total" ? "font-medium" : "text-ink-2"}`}>{step.type === "cost" ? `− ${formatInr(-step.value)}` : formatInr(step.value)}</span>
            </li>
          );
        })}
      </ol>
      {data.leftOut.length > 0 && <p className="text-xs text-muted">Not drawn, for want of a figure: {data.leftOut.join(", ")}. The result is better than it looks until they are known.</p>}
    </figure>
  );
}
