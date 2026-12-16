import Link from "next/link";
import { DataTable } from "@/components/ui/DataTable";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { KpiGrid } from "@/features/dashboard/KpiGrid";
import { ProfitNotices } from "@/features/profitability/ProfitNotices";
import { ProfitabilityPage } from "@/features/profitability/ProfitabilityPage";
import { dashboardContext } from "@/lib/dashboard/context";
import { comparedWith } from "@/lib/date-range";
import { formatInr, formatInteger, formatPercent, formatRatio } from "@/lib/format";
import { PROFIT_DEFINITIONS } from "@/lib/metrics/definitions";
import { ratio } from "@/lib/metrics/formulas";
import { profitByProduct, type ProductProfit } from "@/lib/metrics/profitability";

const PATH = "/profitability/product-profitability";
const dash = "—";
const LIMIT = 1000;
const HERE = new Set(["Product contribution", "Break-even ROAS", "Product cost (COGS)", "Data status"]);

type View = "all" | "loss" | "margin";
const VIEWS: { key: View; label: string }[] = [
  { key: "all", label: "Biggest sales first" },
  { key: "margin", label: "Weakest margin first" },
  { key: "loss", label: "Loss-making only" },
];

const margin = (row: ProductProfit): number | null => ratio(row.contribution, row.revenue);
const breakEven = (row: ProductProfit): number | null => (row.contribution > 0 ? ratio(row.revenue, row.contribution) : null);
const productCost = (row: ProductProfit): number => row.cogs + row.cogsEstimated;

export default async function ProductProfitabilityPage(props: PageProps<"/profitability/product-profitability">) {
  const ctx = await dashboardContext(PATH, props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, scope, filters, current, timeZone } = ctx;
  const params = await props.searchParams;
  const requested = typeof params.view === "string" ? params.view : "all";
  const view: View = VIEWS.some((entry) => entry.key === requested) ? (requested as View) : "all";
  const hrefFor = (key: View) => `${PATH}?${[ctx.query, key === "all" ? "" : `view=${key}`].filter(Boolean).join("&")}`;

  return (
    <ProfitabilityPage
      ctx={ctx}
      path={PATH}
      exportIds={["product-profitability", "contribution-daily", "pnl"]}
      render={async (data) => {
        const statement = data.statement.current;
        const worked = data.ordersCovered !== "none";
        const all = worked ? await profitByProduct(user.businessId, current, timeZone, LIMIT) : [];
        const losing = all.filter((row) => row.contribution < 0);
        const rows = (view === "loss" ? losing : [...all]).sort((a, b) => {
          if (view === "margin") return (margin(a) ?? 1) - (margin(b) ?? 1) || b.revenue - a.revenue;
          return view === "loss" ? a.contribution - b.contribution : b.revenue - a.revenue || a.key.localeCompare(b.key);
        });
        const uncosted = all.filter((row) => row.uncostedValue > 0).length;
        const total = all.reduce((sum, row) => sum + row.contribution, 0);

        return (
          <>
            <KpiGrid compareLabel={comparedWith(filters.compare.preset, scope.compare)} items={[data.tiles.before_marketing, data.tiles.margin_before, data.tiles.break_even_roas, data.tiles.cogs]} />

            <div className="grid grid-cols-[repeat(auto-fill,minmax(13.5rem,1fr))] gap-3">
              {[
                ["Products sold", formatInteger(all.filter((row) => row.units > 0).length), "SKUs with units kept in this period"],
                ["Loss-making products", formatInteger(losing.length), losing.length === 0 ? "None, before marketing" : "Contribution below zero, before marketing"],
                ["Without a product cost", formatInteger(uncosted), uncosted === 0 ? "Every product has a cost" : "Their margins are overstated"],
              ].map(([label, value, note]) => (
                <div key={label} className="flex min-h-36 flex-col gap-1 rounded-lg border border-line bg-surface p-4">
                  <h3 className="text-sm text-ink-2">{label}</h3>
                  <p className="text-[1.75rem] font-semibold leading-9 tracking-tight">{value}</p>
                  <p className="mt-auto pt-2 text-xs text-muted">{note}</p>
                </div>
              ))}
            </div>

            <ProfitNotices statement={statement} shipmentsImported={data.shipmentsImported} />

            <Notice title="How the costs are shared among products">
              An order&apos;s revenue and its packaging, shipping, return and payment costs are shared among its products in proportion to what each sold for; a product&apos;s own product cost goes to it alone. Marketing isn&apos;t shared out, so
              every figure here is before it: break-even ROAS is the return a product&apos;s ads must reach to cover themselves.
            </Notice>

            <section aria-labelledby="products-title" className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id="products-title" className="text-base font-semibold">
                  Contribution by product
                </h2>
                <nav aria-label="Order the products" className="inline-flex overflow-hidden rounded-md border border-line-strong text-sm">
                  {VIEWS.map((entry) => (
                    <Link
                      key={entry.key}
                      href={hrefFor(entry.key)}
                      aria-current={view === entry.key ? "page" : undefined}
                      className={`inline-flex h-9 items-center px-3 transition-colors ${view === entry.key ? "bg-ink text-page" : "bg-surface hover:bg-wash"}`}
                    >
                      {entry.label}
                    </Link>
                  ))}
                </nav>
              </div>
              <DataTable
                caption="Contribution before marketing by product"
                rows={rows}
                rowKey={(row) => row.key}
                empty={view === "loss" ? "No product loses money before marketing in this period." : "No products sold in this period."}
                columns={[
                  {
                    key: "product",
                    header: "Product",
                    render: (row) => (
                      <span>
                        <span className="font-medium">{row.sku ?? row.key}</span>
                        {row.title && row.title !== row.sku && <span className="block max-w-64 truncate text-xs text-muted">{row.title}</span>}
                      </span>
                    ),
                  },
                  {
                    key: "units",
                    header: "Units kept",
                    align: "right",
                    render: (row) => (
                      <span>
                        {formatInteger(row.units)}
                        {row.returnedUnits > 0 && <span className="block text-xs text-muted">{formatInteger(row.returnedUnits)} came back</span>}
                      </span>
                    ),
                  },
                  { key: "revenue", header: "Revenue kept", align: "right", render: (row) => formatInr(row.revenue) },
                  {
                    key: "cogs",
                    header: "Product cost",
                    align: "right",
                    render: (row) =>
                      row.uncostedValue > 0 && productCost(row) === 0 ? (
                        <span className="text-muted" title="No product cost is set for this product">
                          Not set
                        </span>
                      ) : (
                        <span>
                          {formatInr(productCost(row))}
                          {row.uncostedValue > 0 && <span className="block text-xs text-muted">partly not set</span>}
                          {row.cogsEstimated > 0 && <span className="block text-xs text-muted">estimate</span>}
                        </span>
                      ),
                  },
                  { key: "handling", header: "Packing and handling", align: "right", hideOnNarrow: true, render: (row) => formatInr(row.packaging) },
                  { key: "shipping", header: "Shipping", align: "right", hideOnNarrow: true, render: (row) => formatInr(row.shipping) },
                  { key: "rto", header: "Came back (cost)", align: "right", hideOnNarrow: true, render: (row) => formatInr(row.rtoCost) },
                  { key: "fees", header: "Payment fees", align: "right", hideOnNarrow: true, render: (row) => formatInr(row.paymentFees) },
                  {
                    key: "contribution",
                    header: "Contribution",
                    align: "right",
                    render: (row) => (
                      <span className="font-medium">
                        {formatInr(row.contribution)}
                        {row.contribution < 0 && <span className="block text-xs font-normal text-critical">Loses money</span>}
                      </span>
                    ),
                  },
                  { key: "margin", header: "Margin", align: "right", render: (row) => (margin(row) === null ? dash : formatPercent(margin(row)!, 1)) },
                  {
                    key: "roas",
                    header: "Break-even ROAS",
                    align: "right",
                    render: (row) => (breakEven(row) === null ? <span title="Contribution isn't positive, so no ad spend can pay for itself">{dash}</span> : formatRatio(breakEven(row)!)),
                  },
                ]}
                footer={
                  all.length > 0 && (
                    <tr>
                      <td className="px-3 py-2.5">All products</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatInteger(all.reduce((sum, row) => sum + row.units, 0))}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatInr(all.reduce((sum, row) => sum + row.revenue, 0))}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatInr(all.reduce((sum, row) => sum + productCost(row), 0))}</td>
                      <td className="hidden px-3 py-2.5 text-right tabular-nums sm:table-cell">{formatInr(all.reduce((sum, row) => sum + row.packaging, 0))}</td>
                      <td className="hidden px-3 py-2.5 text-right tabular-nums sm:table-cell">{formatInr(all.reduce((sum, row) => sum + row.shipping, 0))}</td>
                      <td className="hidden px-3 py-2.5 text-right tabular-nums sm:table-cell">{formatInr(all.reduce((sum, row) => sum + row.rtoCost, 0))}</td>
                      <td className="hidden px-3 py-2.5 text-right tabular-nums sm:table-cell">{formatInr(all.reduce((sum, row) => sum + row.paymentFees, 0))}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">{formatInr(total)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {(() => {
                          const revenue = all.reduce((sum, row) => sum + row.revenue, 0);
                          const m = ratio(total, revenue);
                          return m === null ? dash : formatPercent(m, 1);
                        })()}
                      </td>
                      <td className="px-3 py-2.5" />
                    </tr>
                  )
                }
              />
              {all.length >= LIMIT && <p className="text-xs text-muted">Showing the {formatInteger(LIMIT)} products with the biggest sales; the totals cover those.</p>}
            </section>

            <details className="rounded-lg border border-line bg-surface px-4 py-3 text-sm">
              <summary className="cursor-pointer font-medium">How this is calculated</summary>
              <dl className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-[14rem_1fr]">
                {PROFIT_DEFINITIONS.filter(([term]) => HERE.has(term)).map(([term, definition]) => (
                  <div key={term} className="contents">
                    <dt className="font-medium">{term}</dt>
                    <dd className="text-ink-2">{definition}</dd>
                  </div>
                ))}
              </dl>
            </details>
          </>
        );
      }}
    />
  );
}
