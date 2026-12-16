import { CircleAlert, Info } from "lucide-react";
import Link from "next/link";
import type { AttentionItem } from "@/lib/metrics/attention";

/** What to look at today, with a link to act on each. Hidden when there is nothing. */
export function AttentionCard({ items }: { items: AttentionItem[] }) {
  if (items.length === 0) {
    return (
      <section aria-labelledby="attention-title" id="attention" className="rounded-xl border border-line bg-surface p-4">
        <h2 id="attention-title" className="text-sm font-semibold">Needs attention today</h2>
        <p className="mt-2 text-sm text-ink-2">Nothing needs you right now.</p>
      </section>
    );
  }
  return (
    <section aria-labelledby="attention-title" id="attention" className="rounded-xl border border-line bg-surface p-4">
      <h2 id="attention-title" className="text-sm font-semibold">Needs attention today</h2>
      <ul className="mt-3 flex flex-col gap-2">
        {items.map((item) => {
          const Icon = item.tone === "warning" ? CircleAlert : Info;
          return (
            <li key={item.key}>
              <Link href={item.href} className="flex items-start gap-3 rounded-lg border border-line px-3 py-2.5 hover:bg-wash focus-visible:outline-2 focus-visible:outline-accent">
                <Icon size={16} aria-hidden className={item.tone === "warning" ? "mt-0.5 shrink-0 text-critical" : "mt-0.5 shrink-0 text-ink-2"} />
                <span>
                  <span className="block text-sm font-medium">{item.title}</span>
                  <span className="block text-xs text-ink-2">{item.detail}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
