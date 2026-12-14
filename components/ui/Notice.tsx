import { CircleCheck, CircleX, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import { Children, isValidElement, type ReactNode } from "react";

/** How much text a notice holds, so a long explanation can fold away while a one-line message stays open. */
function textLength(node: ReactNode): number {
  if (node === null || node === undefined || typeof node === "boolean") return 0;
  if (typeof node === "string" || typeof node === "number") return String(node).length;
  if (Array.isArray(node)) return node.reduce<number>((n, c) => n + textLength(c), 0);
  if (isValidElement<{ children?: ReactNode }>(node)) return Children.toArray(node.props.children).reduce<number>((n, c) => n + textLength(c as ReactNode), 0);
  return 0;
}

/** An info notice longer than this folds under its title. Warnings and errors never do. */
const FOLD_OVER = 170;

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
  /** Force a long info notice open (or a short one folded). By default an info notice over ~170 characters folds. */
  fold?: boolean;
};

export function Notice({ tone = "info", title, children, live, fold }: NoticeProps) {
  const { icon: Icon, iconClass, edgeClass } = TONE[tone];
  const folds = fold ?? (tone === "info" && !!title && !!children && !live && textLength(children) > FOLD_OVER);
  if (folds) {
    return (
      <details className={`group rounded-xl border border-l-[3px] border-line ${edgeClass} bg-surface text-sm`}>
        <summary className="flex cursor-pointer list-none items-center gap-3 p-3.5">
          <Icon size={18} aria-hidden className={`shrink-0 ${iconClass}`} />
          <span className="min-w-0 flex-1 font-medium">{title}</span>
          <span className="shrink-0 text-xs text-muted group-open:hidden">Read more</span>
          <span className="hidden shrink-0 text-xs text-muted group-open:inline">Hide</span>
        </summary>
        <div className="px-3.5 pb-3.5 pl-[2.9rem] text-ink-2">{children}</div>
      </details>
    );
  }
  return (
    <div
      role={tone === "error" ? "alert" : live ? "status" : undefined}
      className={`flex gap-3 rounded-xl border border-l-[3px] border-line ${edgeClass} bg-surface p-3.5 text-sm`}
    >
      <Icon size={18} aria-hidden className={`mt-0.5 shrink-0 ${iconClass}`} />
      <div className="min-w-0 flex-1">
        {title && <p className="font-medium">{title}</p>}
        {children && <div className={`text-ink-2 ${title ? "mt-0.5" : ""}`}>{children}</div>}
      </div>
    </div>
  );
}
