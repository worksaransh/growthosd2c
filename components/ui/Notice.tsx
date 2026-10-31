import { CircleCheck, CircleX, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

type Tone = "info" | "success" | "warning" | "error";

// Icon and wording carry the meaning; the colored edge and icon only reinforce it.
const TONE: Record<Tone, { icon: LucideIcon; iconClass: string; edgeClass: string }> = {
  info: { icon: Info, iconClass: "text-ink-2", edgeClass: "border-l-line-strong" },
  success: { icon: CircleCheck, iconClass: "text-good", edgeClass: "border-l-good" },
  warning: { icon: TriangleAlert, iconClass: "text-warning", edgeClass: "border-l-warning" },
  error: { icon: CircleX, iconClass: "text-critical", edgeClass: "border-l-critical" },
};

type NoticeProps = {
  tone?: Tone;
  title?: string;
  children?: ReactNode;
  /** Announce the notice to screen readers when it appears (for notices that show up after an action). */
  live?: boolean;
};

export function Notice({ tone = "info", title, children, live }: NoticeProps) {
  const { icon: Icon, iconClass, edgeClass } = TONE[tone];
  return (
    <div
      role={tone === "error" ? "alert" : live ? "status" : undefined}
      className={`flex gap-3 rounded-lg border border-l-[3px] border-line ${edgeClass} bg-surface p-3.5 text-sm`}
    >
      <Icon size={18} aria-hidden className={`mt-0.5 shrink-0 ${iconClass}`} />
      <div className="min-w-0 flex-1">
        {title && <p className="font-medium">{title}</p>}
        {children && <div className={`text-ink-2 ${title ? "mt-0.5" : ""}`}>{children}</div>}
      </div>
    </div>
  );
}
