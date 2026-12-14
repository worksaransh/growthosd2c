import { DatabaseZap, Upload } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";
import { SOURCE_LABELS, type AppModule } from "@/lib/nav";
import { checkRequirements, isReady, type Coverage } from "@/lib/requirements";
import { NeedsAndUnlocks } from "./NeedsAndUnlocks";

/**
 * What a screen shows when the data behind it hasn't been imported: what it needs (with what's
 * already in place ticked off) and what it will show, plus the upload that unlocks it. Never a
 * made-up number. (A screen that isn't built yet says "Coming soon" instead: see ComingSoon.)
 */
export function ModuleEmptyState({
  module,
  coverage,
  uploadSources,
}: {
  module: AppModule;
  coverage: Coverage;
  /** The sources the signed-in person may import. When given, the upload button only appears for one of them. */
  uploadSources?: readonly string[];
}) {
  const checks = checkRequirements(module, coverage);
  const ready = isReady(checks);
  const missingSources = checks.filter((check) => !check.met && check.source);
  const uploadSource = missingSources[0]?.source;
  const mayUpload = uploadSource !== undefined && (uploadSources === undefined || uploadSources.includes(uploadSource));

  const title = ready
    ? "Your data is in"
    : missingSources.length === 1
      ? `No ${missingSources[0].label} available`
      : missingSources.length > 1
        ? "No data available yet"
        : "Not enough data yet";

  const description = ready
    ? "There is nothing to show here yet."
    : uploadSource && mayUpload
      ? `Upload your ${SOURCE_LABELS[uploadSource]} export to unlock this screen.`
      : uploadSource
        ? `Someone who can import ${SOURCE_LABELS[uploadSource]} files needs to upload the export to unlock this screen.`
        : "A few inputs it relies on are still missing.";

  return (
    <EmptyState
      ghost
      icon={DatabaseZap}
      title={title}
      description={description}
      action={
        mayUpload && (
          <Link
            href={`/data/import-center?source=${uploadSource}`}
            className="inline-flex h-9 items-center gap-2 rounded-md bg-ink px-3.5 text-sm font-medium text-page hover:opacity-90"
          >
            <Upload size={16} aria-hidden />
            Upload {SOURCE_LABELS[uploadSource]} data
          </Link>
        )
      }
    >
      <NeedsAndUnlocks checks={checks} unlocks={module.unlocks} />
    </EmptyState>
  );
}
