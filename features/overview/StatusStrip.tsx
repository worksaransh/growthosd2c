import { ArrowRight, BadgeCheck, Bell, CircleAlert, Clock, PhoneCall, Info } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { HealthSource } from "./DataHealth";

type Chip = { key: string; icon: ReactNode; text: string; href: string; tone: "warn" | "plain" };

/**
 * "Needs you today": the things waiting on a person, each one a link to where it is done, above the figures.
 * With nothing waiting it says so, and that the data is current, in one line.
 */
export function StatusStrip({
  sources,
  attention,
  openAlerts,
  codToConfirm,
}: {
  sources: HealthSource[];
  attention: number;
  openAlerts: number;
  /** Cash-on-delivery orders waiting for a confirmation call; null when this person can't open that screen. */
  codToConfirm: number | null;
}) {
  const old = sources.filter((s) => s.freshness.state === "old");
  const aging = sources.filter((s) => s.freshness.state === "aging");
  const stale = [...old, ...aging];
  const chips: Chip[] = [];
  if (codToConfirm !== null && codToConfirm > 0) {
    chips.push({ key: "cod", icon: <PhoneCall size={15} aria-hidden />, text: `${codToConfirm} COD order${codToConfirm === 1 ? "" : "s"} to confirm`, href: "/sales/cod-confirm", tone: "warn" });
  }
  if (openAlerts > 0) {
    chips.push({ key: "alerts", icon: <Bell size={15} aria-hidden />, text: `${openAlerts} open alert${openAlerts === 1 ? "" : "s"}`, href: "/alerts", tone: "warn" });
  }
  if (stale.length > 0) {
    const names = stale.map((s) => s.label.replace(/ (orders|ads|shipments|payments)$/i, "")).join(", ");
    chips.push({ key: "behind", icon: old.length ? <CircleAlert size={15} aria-hidden /> : <Clock size={15} aria-hidden />, text: `Behind: ${names}`, href: "/data/import-center", tone: old.length ? "warn" : "plain" });
  }
  if (attention > 0) {
    chips.push({ key: "attention", icon: <Info size={15} aria-hidden />, text: `${attention} thing${attention === 1 ? "" : "s"} to look at`, href: "#attention", tone: "plain" });
  }

  return (
    <section aria-labelledby="needs-you" className="mb-6 rounded-xl border border-line bg-surface px-4 py-3">
      <h2 id="needs-you" className="text-sm font-semibold">
        Needs you today
      </h2>
      {chips.length === 0 ? (
        <p className="mt-1.5 inline-flex items-center gap-1.5 text-sm text-good-ink">
          <BadgeCheck size={16} aria-hidden />
          Nothing is waiting on you, and all data is up to date.
        </p>
      ) : (
        <ul className="mt-2 flex flex-wrap gap-2">
          {chips.map((chip) => (
            <li key={chip.key}>
              {chip.href.startsWith("#") ? (
                <a href={chip.href} className={chipClass(chip.tone)}>
                  {chip.icon}
                  {chip.text}
                  <ArrowRight size={14} aria-hidden className="opacity-60" />
                </a>
              ) : (
                <Link href={chip.href} className={chipClass(chip.tone)}>
                  {chip.icon}
                  {chip.text}
                  <ArrowRight size={14} aria-hidden className="opacity-60" />
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const chipClass = (tone: Chip["tone"]) =>
  `inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors hover:bg-wash focus-visible:outline-2 focus-visible:outline-accent ${
    tone === "warn" ? "border-warning/60 text-ink" : "border-line text-ink-2"
  }`;
