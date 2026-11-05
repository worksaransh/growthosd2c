import Link from "next/link";
import { Notice } from "@/components/ui/Notice";
import { sampleImportCount } from "@/lib/metrics/sample";

/** Shown on every screen while made-up sample files are loaded, so nobody mistakes them for real figures. */
export async function SampleBanner({ businessId }: { businessId: string }) {
  const count = await sampleImportCount(businessId);
  if (count === 0) return null;
  return (
    <div className="mb-4">
      <Notice tone="warning" title="Sample data is loaded">
        {count} of the imports behind these screens {count === 1 ? "is" : "are"} sample files (named SAMPLE-…), not real figures.{" "}
        <Link href="/data/import-history" className="underline underline-offset-2">
          Roll them back in Import History
        </Link>{" "}
        to remove them.
      </Notice>
    </div>
  );
}
