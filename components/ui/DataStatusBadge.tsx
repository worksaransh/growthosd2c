import { BadgeCheck, Calculator, CircleAlert, CircleCheck, CircleMinus, EqualApproximately, TriangleAlert, type LucideIcon } from "lucide-react";
import { DATA_STATUS_HELP, DATA_STATUS_LABEL, type DataStatus } from "@/lib/data-status";

// Icon plus text label on every status, so meaning never rests on color alone.
const ICON: Record<DataStatus, { icon: LucideIcon; className: string }> = {
  verified: { icon: BadgeCheck, className: "text-good" },
  mismatch: { icon: CircleAlert, className: "text-critical" },
  actual: { icon: CircleCheck, className: "text-good" },
  calculated: { icon: Calculator, className: "text-ink-2" },
  estimated: { icon: EqualApproximately, className: "text-ink-2" },
  partial: { icon: TriangleAlert, className: "text-warning" },
  missing: { icon: CircleMinus, className: "text-muted" },
};

export function DataStatusBadge({ status, quiet = false }: { status: DataStatus; /** Plain icon and word, no pill: for tiles, where every card carries one. */ quiet?: boolean }) {
  const { icon: Icon, className } = ICON[status];
  if (quiet) {
    return (
      <span title={DATA_STATUS_HELP[status]} className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-muted">
        <Icon size={12} aria-hidden className={className} />
        {DATA_STATUS_LABEL[status]}
      </span>
    );
  }
  return (
    <span
      title={DATA_STATUS_HELP[status]}
      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-wash px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-ink-2"
    >
      <Icon size={12} aria-hidden className={className} />
      {DATA_STATUS_LABEL[status]}
    </span>
  );
}
