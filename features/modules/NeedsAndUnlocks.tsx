import { Circle, CircleCheck } from "lucide-react";
import type { RequirementCheck } from "@/lib/requirements";

type Props = {
  checks: RequirementCheck[];
  unlocks?: string[];
  needsHeading?: string;
  unlocksHeading?: string;
};

/** The two lists under an empty or not-yet-built screen: what it needs (ticked once that is in place) and what it will show. */
export function NeedsAndUnlocks({ checks, unlocks = [], needsHeading = "What it needs", unlocksHeading = "What you'll see" }: Props) {
  if (checks.length === 0 && unlocks.length === 0) return null;
  const both = checks.length > 0 && unlocks.length > 0;

  return (
    <div className={`mt-2 grid w-full gap-6 text-left ${both ? "sm:grid-cols-2" : "mx-auto max-w-md"}`}>
      {checks.length > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">{needsHeading}</h3>
          <ul className="flex flex-col gap-1.5">
            {checks.map((check) => {
              const Icon = check.met ? CircleCheck : Circle;
              return (
                <li key={check.label} className="flex items-start gap-2 text-sm">
                  <Icon size={16} aria-hidden className={`mt-0.5 shrink-0 ${check.met ? "text-good" : "text-muted"}`} />
                  <span>
                    {check.label}
                    <span className="sr-only">{check.met ? " (available)" : " (missing)"}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {unlocks.length > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">{unlocksHeading}</h3>
          <ul className="flex flex-col gap-1.5 text-sm text-ink-2">
            {unlocks.map((item) => (
              <li key={item} className="flex gap-2">
                <span aria-hidden className="text-muted">
                  ·
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
