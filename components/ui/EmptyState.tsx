import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

type EmptyStateProps = {
  icon: LucideIcon;
  title: string;
  description?: string;
  /** Extra content under the description, e.g. a requirements checklist. */
  children?: ReactNode;
  action?: ReactNode;
  /** Draw a faint outline of the screen (tiles and a chart) behind the message, so an empty screen still shows its shape. */
  ghost?: boolean;
};

function GhostPreview() {
  return (
    <div aria-hidden className="pointer-events-none mx-auto mb-8 flex max-w-3xl flex-col gap-3 opacity-60">
      <div className="grid grid-cols-4 gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-14 rounded-lg border border-dashed border-line-strong bg-wash" />
        ))}
      </div>
      <svg viewBox="0 0 400 90" className="h-24 w-full rounded-lg border border-dashed border-line-strong bg-wash" preserveAspectRatio="none">
        <polyline fill="none" stroke="currentColor" className="text-muted" strokeWidth="2" strokeDasharray="5 5" points="0,70 50,55 100,62 150,35 200,45 250,25 300,38 350,15 400,28" />
      </svg>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, children, action, ghost = false }: EmptyStateProps) {
  return (
    <section className="rounded-lg border border-line bg-surface px-6 py-10">
      {ghost && <GhostPreview />}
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
