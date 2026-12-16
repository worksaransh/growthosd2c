import { BadgeCheck, CircleAlert, CircleMinus, Clock } from "lucide-react";
import Link from "next/link";
import { ScopeSummary } from "@/components/shell/ScopeSummary";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { BrandChip } from "@/features/brands/BrandChip";
import { formatDay } from "@/features/imports/format";
import { allBrands, type BrandRow } from "@/lib/dashboard/all-brands";
import { dashboardContext } from "@/lib/dashboard/context";
import type { FreshnessState } from "@/lib/dashboard/freshness";
import { COMPARE_LABELS, comparedWith } from "@/lib/date-range";
import { findModule } from "@/lib/nav";
import { formatInr, formatInteger } from "@/lib/format";

const PATH = "/all-brands";
const dash = "—";
const FRESH: Record<FreshnessState, { word: string; icon: typeof BadgeCheck; tone: string }> = {
  fresh: { word: "Fresh", icon: BadgeCheck, tone: "text-good-ink" },
  aging: { word: "Getting old", icon: Clock, tone: "text-ink-2" },
  old: { word: "Old", icon: CircleAlert, tone: "text-critical" },
  none: { word: "No data", icon: CircleMinus, tone: "text-muted" },
};

const money = (value: number | null) => (value === null ? dash : formatInr(value));

function change(row: BrandRow): string | null {
  if (row.netRevenue === null || row.previousNetRevenue === null || row.previousNetRevenue === 0) return null;
  const percent = ((row.netRevenue - row.previousNetRevenue) / row.previousNetRevenue) * 100;
  return `${percent > 0 ? "+" : ""}${percent.toFixed(1)}%`;
}

export default async function AllBrandsPage(props: PageProps<"/all-brands">) {
  const ctx = await dashboardContext(PATH, props.searchParams);
  if (!ctx) return null;
  const { user, scope, filters } = ctx;
  const rows = await allBrands(user.id, user.brands, scope.range, scope.compare);
  const seen = rows.filter((row) => row.netRevenue !== null);
  const total = (pick: (row: BrandRow) => number | null): number | null => {
    const values = rows.map(pick).filter((value): value is number => value !== null);
    return values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0);
  };
  const totalRevenue = total((row) => row.netRevenue);
  const totalSpend = total((row) => row.adSpend);
  const incomplete = rows.some((row) => row.covered !== null && row.covered !== "complete");
  const hidden = rows.filter((row) => row.covered === null && row.netRevenue === null);

  return (
    <>
      <PageHeader title="All brands" description={findModule(PATH)?.description} />
      <ScopeSummary range={scope.range} compare={scope.compare} compareLabel={COMPARE_LABELS[filters.compare.preset]} />
      <div className="flex flex-col gap-5">
        {user.brands.length < 2 && (
          <Notice tone="info" title="You can open one brand">
            This screen compares brands. An Owner can add you to another brand, or add a brand on Settings, Brands.
          </Notice>
        )}
        {incomplete && (
          <Notice tone="warning" title="Some brands don't have every day of this period">
            A brand whose imported orders don&apos;t cover the dates is marked below, so its figures (and the total) are partial.
          </Notice>
        )}
        <div className="overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full min-w-[720px] border-collapse text-sm tabular-nums">
            <caption className="sr-only">Each brand&apos;s figures for the chosen dates, in rupees</caption>
            <thead>
              <tr className="border-b border-line text-left text-xs text-muted">
                <th scope="col" className="px-3 py-2 font-medium">Brand</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Net revenue</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">vs {comparedWith(filters.compare.preset, scope.compare)}</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Orders</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Average order</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Ad spend</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">MER</th>
                <th scope="col" className="px-3 py-2 font-medium">Data</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const state = row.freshness ? FRESH[row.freshness.state] : null;
                const Icon = state?.icon;
                const delta = change(row);
                return (
                  <tr key={row.brand.id} className="border-b border-line">
                    <th scope="row" className="px-3 py-2.5 text-left font-medium">
                      <span className="inline-flex items-center gap-2">
                        <BrandChip id={row.brand.id} name={row.brand.name} size="sm" />
                        {row.brand.name}
                      </span>
                    </th>
                    {row.netRevenue === null && row.covered === null ? (
                      <td colSpan={6} className="px-3 py-2.5 text-muted">
                        Your role in this brand doesn&apos;t include revenue.
                      </td>
                    ) : (
                      <>
                        <td className="px-3 py-2.5 text-right">
                          {money(row.netRevenue)}
                          {row.covered && row.covered !== "complete" && <span className="ml-1 text-xs text-muted">({row.covered === "none" ? "no orders" : "partial"})</span>}
                        </td>
                        <td className="px-3 py-2.5 text-right text-ink-2">{delta ?? dash}</td>
                        <td className="px-3 py-2.5 text-right">{row.orders === null ? dash : formatInteger(row.orders)}</td>
                        <td className="px-3 py-2.5 text-right">{money(row.aov)}</td>
                        <td className="px-3 py-2.5 text-right">{money(row.adSpend)}</td>
                        <td className="px-3 py-2.5 text-right">{row.mer === null ? dash : `${row.mer}×`}</td>
                      </>
                    )}
                    <td className="px-3 py-2.5">
                      {state && Icon ? (
                        <span className={`inline-flex items-center gap-1 text-xs font-medium ${state.tone}`}>
                          <Icon size={13} aria-hidden />
                          {state.word}
                          {row.freshness?.upTo && <span className="font-normal text-muted">· to {formatDay(row.freshness.upTo)}</span>}
                        </span>
                      ) : (
                        dash
                      )}
                    </td>
                  </tr>
                );
              })}
              {seen.length > 1 && (
                <tr className="font-semibold">
                  <th scope="row" className="px-3 py-2.5 text-left">
                    Total of the brands above
                  </th>
                  <td className="px-3 py-2.5 text-right">{money(totalRevenue)}</td>
                  <td />
                  <td className="px-3 py-2.5 text-right">{formatInteger(rows.reduce((sum, row) => sum + (row.orders ?? 0), 0))}</td>
                  <td />
                  <td className="px-3 py-2.5 text-right">{money(totalSpend)}</td>
                  <td className="px-3 py-2.5 text-right">{totalRevenue !== null && totalSpend ? `${Math.round((totalRevenue / totalSpend) * 100) / 100}×` : dash}</td>
                  <td />
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-ink-2">
          Net revenue is items at the price paid, less discounts, cancellations and refunds (GST included), counted on the day the order was placed. MER is net revenue divided by ad spend, shown
          only where the brand has ad figures. The total adds only the brands shown, and a brand your role can&apos;t see revenue for is left out of it.
          {hidden.length > 0 && ` ${hidden.length} brand${hidden.length === 1 ? " is" : "s are"} left out for that reason.`} Open a brand from the switcher for its own screens, or{" "}
          <Link href="/" className="underline">
            go to the Overview
          </Link>
          .
        </p>
      </div>
    </>
  );
}
