import { Hourglass } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";
import { SOURCE_LABELS, type AppModule, type SourceKey } from "@/lib/nav";
import { checkRequirements, type Coverage } from "@/lib/requirements";
import { NeedsAndUnlocks } from "./NeedsAndUnlocks";

/** "Prozo", "Prozo and PayU", "A, B and C". */
function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * What a planned screen shows until it is built: that it is coming, what it will need and what it will show. It never shows
 * a number. The Import Center takes files for sources that have no importer yet (they are stored as uploaded), so the screen
 * says so rather than sending anyone to upload something that can't light it up yet.
 */
export function ComingSoon({
  module,
  coverage,
  storedOnly,
  canUpload,
}: {
  module: AppModule;
  coverage: Coverage;
  /** Sources this screen draws on that have no importer yet, so their files are only stored. */
  storedOnly: readonly SourceKey[];
  canUpload: boolean;
}) {
  const checks = checkRequirements(module, coverage);
  const names = joinNames(storedOnly.map((source) => SOURCE_LABELS[source]));

  return (
    <EmptyState
      icon={Hourglass}
      title="Coming soon"
      description={`${module.title} isn't built yet. When it is, it will show only your real data, never placeholder numbers.`}
    >
      <NeedsAndUnlocks
        checks={checks}
        unlocks={module.unlocks}
        needsHeading="What it will need"
        unlocksHeading={module.tool ? "What you'll be able to do" : "What you'll see"}
      />
      {storedOnly.length > 0 && (
        <p className="max-w-md text-xs text-muted">
          {names} files can already be uploaded in the{" "}
          {canUpload ? (
            <Link href="/data/import-center" className="font-medium text-ink-2 underline underline-offset-2 hover:text-ink">
              Import Center
            </Link>
          ) : (
            "Import Center"
          )}
          . They are checked and kept exactly as uploaded, and will feed this screen once it and their importer are built.
        </p>
      )}
    </EmptyState>
  );
}
