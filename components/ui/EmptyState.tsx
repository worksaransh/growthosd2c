import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

type EmptyStateProps = {
  icon: LucideIcon;
  title: string;
  description?: string;
  /** Extra content under the description, e.g. a requirements checklist. */
  children?: ReactNode;
  action?: ReactNode;
};

export function EmptyState({ icon: Icon, title, description, children, action }: EmptyStateProps) {
  return (
    <section className="rounded-lg border border-line bg-surface px-6 py-10">
      <div className="mx-auto flex max-w-xl flex-col items-start gap-3 sm:items-center sm:text-center">
        <span className="flex size-10 items-center justify-center rounded-full border border-line text-ink-2">
          <Icon size={20} aria-hidden />
        </span>
        <h2 className="text-base font-semibold">{title}</h2>
        {description && <p className="text-sm text-ink-2">{description}</p>}
        {children}
        {action && <div className="mt-1">{action}</div>}
      </div>
    </section>
  );
}
