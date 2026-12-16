import Link from "next/link";
import { sampleImportCount } from "@/lib/metrics/sample";

/** Shown on every screen while made-up sample files are loaded, so nobody mistakes them for real figures. */
export async function SampleBanner({ businessId }: { businessId: string }) {
  const count = await sampleImportCount(businessId);
  if (count === 0) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-warning/40 bg-surface px-3 py-2 text-sm">
      <span className="font-medium text-warning">Sample data</span>
      <span className="text-ink-2">
        {count} import{count === 1 ? "" : "s"} here {count === 1 ? "is" : "are"} made-up SAMPLE files, not real figures.{" "}
        <Link href="/data/import-history" className="underline underline-offset-2">
          Remove in Import History
        </Link>
      </span>
    </div>
  );
}
