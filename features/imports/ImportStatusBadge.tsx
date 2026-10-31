import { Ban, CircleCheck, CirclePlay, CircleX, Clock, Hourglass, LoaderCircle, Undo2, type LucideIcon } from "lucide-react";
import { STATUS_LABEL, type ImportStatusName } from "@/lib/imports/state";

const STATUS: Record<ImportStatusName, { icon: LucideIcon; className: string; spin?: boolean }> = {
  uploaded: { icon: Clock, className: "text-ink-2" },
  queued_validation: { icon: Hourglass, className: "text-ink-2" },
  validating: { icon: LoaderCircle, className: "text-accent", spin: true },
  ready: { icon: CirclePlay, className: "text-accent" },
  queued_import: { icon: Hourglass, className: "text-ink-2" },
  importing: { icon: LoaderCircle, className: "text-accent", spin: true },
  complete: { icon: CircleCheck, className: "text-good" },
  failed: { icon: CircleX, className: "text-critical" },
  cancelled: { icon: Ban, className: "text-muted" },
  rolled_back: { icon: Undo2, className: "text-muted" },
};

/** An import's status as an icon plus its name, so it never relies on color alone. */
export function ImportStatusBadge({ status }: { status: ImportStatusName }) {
  const { icon: Icon, className, spin } = STATUS[status];
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-ink-2">
      <Icon size={12} aria-hidden className={`${className} ${spin ? "motion-safe:animate-spin" : ""}`} />
      {STATUS_LABEL[status]}
    </span>
  );
}
