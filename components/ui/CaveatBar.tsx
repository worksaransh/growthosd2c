import { TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Folds a stack of data warnings into one line the reader opens when they want the detail. The line itself still says
 * the figures come with caveats, so nothing is hidden, and the table below is no longer pushed off the screen.
 */
export function CaveatBar({ headline = "These figures come with caveats", children }: { headline?: string; children: ReactNode }) {
  return (
    <details className="group rounded-lg border border-line border-l-4 border-l-warning bg-surface">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-sm marker:hidden [&::-webkit-details-marker]:hidden">
        <TriangleAlert size={16} aria-hidden className="shrink-0 text-warning" />
        <span className="font-medium">{headline}</span>
        <span className="ml-auto text-xs text-muted group-open:hidden">Read why</span>
        <span className="ml-auto hidden text-xs text-muted group-open:inline">Hide</span>
      </summary>
      <div className="flex flex-col gap-3 border-t border-line p-3">{children}</div>
    </details>
  );
}
