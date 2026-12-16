import { Circle, CircleCheck, Upload } from "lucide-react";
import Link from "next/link";
import { SOURCE_LABELS, type SourceKey } from "@/lib/nav";
import type { Coverage } from "@/lib/requirements";

type Step = { key: string; label: string; sources: SourceKey[] };

const DATA_STEPS: Step[] = [
  { key: "shopify", label: "Shopify orders and products", sources: ["shopify"] },
  { key: "ads", label: "Ad spend (Meta Ads and Google Ads)", sources: ["meta_ads", "google_ads"] },
  { key: "prozo", label: "Shipping and stock (Prozo)", sources: ["prozo"] },
  { key: "payu", label: "Payments (PayU)", sources: ["payu"] },
];

type Business = { name: string; currency: string; timezone: string };

/** First-run guidance. Disappears once every data source has been imported. */
export function SetupChecklist({ coverage, business }: { coverage: Coverage; business: Business }) {
  const steps = DATA_STEPS.map((step) => {
    const parts = step.sources.map((source) => ({ source, done: coverage[source] }));
    return { ...step, parts, done: parts.every((part) => part.done) };
  });

  const total = steps.length + 1; // the business details step is always done
  const completed = 1 + steps.filter((step) => step.done).length;
  if (completed === total) return null;

  const nextSource = steps.find((step) => !step.done)?.parts.find((part) => !part.done)?.source;
  const startedData = steps.some((step) => step.parts.some((part) => part.done));

  return (
    <details open={!startedData} className="mt-8 rounded-lg border border-line bg-surface p-5">
      <summary className="cursor-pointer text-sm font-medium">
        Finish setting up <span className="font-normal text-ink-2">· {completed} of {total} steps{nextSource ? ` · next: ${SOURCE_LABELS[nextSource]}` : ""}</span>
      </summary>
      <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 id="setup-title" className="text-base font-semibold">
            {startedData ? "Keep going" : "Your dashboard is ready"}
          </h2>
          <p className="mt-1 text-sm text-ink-2">
            {startedData
              ? `Great. Now upload your ${nextSource ? SOURCE_LABELS[nextSource] : ""} export.`
              : "Start by uploading your Shopify orders export. Everything else builds on it."}
          </p>
        </div>
        {nextSource && (
          <Link
            href={`/data/import-center?source=${nextSource}`}
            className="inline-flex h-9 shrink-0 items-center gap-2 rounded-md bg-ink px-3.5 text-sm font-medium text-page hover:opacity-90"
          >
            <Upload size={16} aria-hidden />
            Upload {SOURCE_LABELS[nextSource]} data
          </Link>
        )}
      </div>

      <div className="mt-4">
        <div
          role="progressbar"
          aria-label="Setup progress"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={completed}
          className="h-1.5 w-full overflow-hidden rounded-full bg-line"
        >
          <div className="h-full rounded-full bg-accent" style={{ width: `${(completed / total) * 100}%` }} />
        </div>
        <p className="mt-1.5 text-xs text-muted">
          {completed} of {total} steps complete
        </p>
      </div>

      <ul className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2">
        <Item done label="Business details" detail={`${business.name} · ${business.currency} · ${business.timezone}`} />
        {steps.map((step) => (
          <Item
            key={step.key}
            done={step.done}
            label={step.label}
            detail={
              step.parts.length === 1
                ? step.done
                  ? "Uploaded"
                  : "Not uploaded yet"
                : step.parts.map((part) => `${SOURCE_LABELS[part.source]}: ${part.done ? "uploaded" : "not uploaded"}`).join(" · ")
            }
          />
        ))}
      </ul>
    </details>
  );
}

function Item({ done, label, detail }: { done: boolean; label: string; detail: string }) {
  const Icon = done ? CircleCheck : Circle;
  return (
    <li className="flex items-start gap-2.5">
      <Icon size={18} aria-hidden className={`mt-0.5 shrink-0 ${done ? "text-good" : "text-muted"}`} />
      <div>
        <p className="text-sm font-medium">
          {label}
          <span className="sr-only">{done ? " (done)" : " (to do)"}</span>
        </p>
        <p className="text-xs text-muted">{detail}</p>
      </div>
    </li>
  );
}
