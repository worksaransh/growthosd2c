import Link from "next/link";
import { Notice } from "@/components/ui/Notice";
import { formatDay } from "@/features/imports/format";
import { CHECK_METRICS, type PeriodCheck } from "@/lib/reconciliation/source-check";

const when = (iso: string) => formatDay(iso.slice(0, 10));

/**
 * What a check against the source system's own report says about THIS period, said on the screen that shows it: that the figures agree (Verified),
 * that they don't (Mismatch), or that a check was made but the orders have changed since, so it vouches for nothing now. Nothing when no check was
 * made for exactly this period.
 */
export function SourceCheckNotice({ check }: { check: PeriodCheck | null }) {
  if (!check) return null;
  const link = (
    <Link href="/data/source-check" className="underline underline-offset-2">
      Source check
    </Link>
  );
  const names = (status: "verified" | "mismatch") => check.results.filter((result) => result.status === status).map((result) => result.label.split(" (")[0].toLowerCase());
  if (check.overall === "stale") {
    return (
      <Notice tone="info" title="A check against Shopify is out of date">
        This period was checked against Shopify&apos;s own report on {when(check.checkedAt)}, but the imported orders have changed since, so that check no longer vouches for these figures. Compare again on {link}.
      </Notice>
    );
  }
  if (check.overall === "mismatch") {
    const off = names("mismatch");
    return (
      <Notice tone="warning" title="Mismatch with Shopify's own report">
        For exactly this period, {off.join(", ")} {off.length === 1 ? "doesn't" : "don't"} match what Shopify&apos;s report says (checked {when(check.checkedAt)}). The tiles below that this affects are marked Mismatch. See {link} for the differences and what usually causes them.
      </Notice>
    );
  }
  return (
    <Notice tone="success" title="Verified against Shopify's own report">
      For exactly this period, {check.results.length} of {CHECK_METRICS.length} figures (orders, sales before shipping, shipping and taxes) match Shopify&apos;s report, checked {when(check.checkedAt)} by {check.checkedBy}. Cancellations, refunds and the other tiles are not part of that check. {link}
    </Notice>
  );
}
