import { BarList } from "@/components/charts/BarList";
import { DataTable } from "@/components/ui/DataTable";
import { AccessDenied } from "@/features/access/AccessDenied";
import { DashboardHeader } from "@/features/dashboard/DashboardHeader";
import { KpiGrid } from "@/features/dashboard/KpiGrid";
import { PeriodNotice } from "@/features/dashboard/PeriodNotice";
import { ModuleEmptyState } from "@/features/modules/ModuleEmptyState";
import { importableSources } from "@/lib/access/permissions";
import { getCoverage } from "@/lib/coverage";
import { dashboardContext } from "@/lib/dashboard/context";
import { loadSales } from "@/lib/dashboard/sales-data";
import { comparedWith } from "@/lib/date-range";
import { formatInr, formatInteger } from "@/lib/format";
import { PRODUCT_DEFINITIONS } from "@/lib/metrics/definitions";
import { catalogWithSales, hasCatalog } from "@/lib/metrics/catalog";
import { windowOf } from "@/lib/metrics/period";
import { productTotals, salesByProduct } from "@/lib/metrics/sales";
import { findModule } from "@/lib/nav";

export default async function ProductsPage(props: PageProps<"/products">) {
  const ctx = await dashboardContext("/products", props.searchParams);
  if (!ctx) return <AccessDenied />;
  const { user, granted, filters, scope, current } = ctx;
  const appModule = findModule("/products")!;

  const sales = await loadSales(ctx);
  const header = <DashboardHeader ctx={ctx} path="/products" importSources={["shopify"]} exportIds={["products"]} hasData={sales.coverage !== null} />;
  if (sales.coverage === null) {
    return (
      <>
        {header}
        <ModuleEmptyState module={appModule} coverage={await getCoverage(user.businessId)} uploadSources={importableSources(granted)} />
      </>
    );
  }

  const products = sales.covered === "none" ? [] : await salesByProduct(user.businessId, current, 1000);
  // The whole, worked out in the database: with more than a thousand products the list above is cut off and its sum would be short.
  const whole = sales.covered === "none" ? { netOfDiscounts: 0, units: 0 } : await productTotals(user.businessId, current);
  const catalog = (await hasCatalog(user.businessId)) ? await catalogWithSales(user.businessId, windowOf(scope.range, ctx.timeZone)) : [];
  const listedValue = products.reduce((sum, product) => sum + product.netOfDiscounts, 0);

  return (
    <>
      {header}
      <div className="flex flex-col gap-8">
        <PeriodNotice range={scope.range} coverage={sales.coverage} />
        <KpiGrid compareLabel={comparedWith(filters.compare.preset, scope.compare)} items={[sales.tiles.units, sales.tiles.revenue, sales.tiles.discounts, sales.tiles.discount_rate]} />

        {catalog.length > 0 && (
          <section aria-labelledby="catalog-title">
            <h2 id="catalog-title" className="mb-1 text-base font-semibold">
              Catalog: every product in Shopify ({formatInteger(catalog.length)})
            </h2>
            <p className="mb-3 text-xs text-muted">
              Products that never sold are here too. Units and value are for the period selected and are matched by SKU; stock is the latest count (a dash means no stock count has the SKU).
              {` ${formatInteger(catalog.filter((c) => c.units === 0).length)} of them sold nothing in this period.`}
            </p>
            <DataTable
              caption="Every product in the Shopify catalog with its price, stock and what it sold in the period"
              rows={catalog}
              rowKey={(c) => c.id}
              columns={[
                { key: "title", header: "Product", render: (c) => <span className="font-medium">{c.title}</span> },
                { key: "status", header: "Status", hideOnNarrow: true, render: (c) => (c.status ? c.status.charAt(0) + c.status.slice(1).toLowerCase() : "—") },
                { key: "type", header: "Type", hideOnNarrow: true, render: (c) => c.type ?? "—" },
                { key: "variants", header: "Variants", align: "right", hideOnNarrow: true, render: (c) => formatInteger(c.variants) },
                { key: "price", header: "Price", align: "right", render: (c) => (c.priceFrom === null ? "—" : c.priceFrom === c.priceTo ? formatInr(c.priceFrom) : `${formatInr(c.priceFrom)} – ${formatInr(c.priceTo ?? c.priceFrom)}`) },
                { key: "stock", header: "In stock", align: "right", render: (c) => (c.stock === null ? "—" : formatInteger(c.stock)) },
                { key: "units", header: "Units sold", align: "right", render: (c) => formatInteger(c.units) },
                { key: "revenue", header: "Value", align: "right", render: (c) => formatInr(c.revenue) },
              ]}
            />
          </section>
        )}

        {products.length > 0 && (
          <>
            <div className="grid gap-6 md:grid-cols-2">
              <section aria-labelledby="value-title" className="rounded-lg border border-line bg-surface p-4">
                <h2 id="value-title" className="mb-3 text-sm font-semibold">
                  Top products by value
                </h2>
                <BarList label="Net-of-discount value by product" bars={products.slice(0, 8).map((product) => ({ label: product.title ?? product.key, value: product.netOfDiscounts, detail: product.sku ?? "no SKU" }))} format={formatInr} total={whole.netOfDiscounts} />
              </section>
              <section aria-labelledby="units-title" className="rounded-lg border border-line bg-surface p-4">
                <h2 id="units-title" className="mb-3 text-sm font-semibold">
                  Top products by units
                </h2>
                <BarList
                  label="Units by product"
                  bars={[...products].sort((a, b) => b.units - a.units).slice(0, 8).map((product) => ({ label: product.title ?? product.key, value: product.units, detail: product.sku ?? "no SKU" }))}
                  format={formatInteger}
                  total={whole.units}
                />
              </section>
            </div>

            <section aria-labelledby="all-title">
              <h2 id="all-title" className="mb-3 text-base font-semibold">
                All products sold ({formatInteger(products.length)})
              </h2>
              <DataTable
                caption="Units and value by product"
                rows={products}
                rowKey={(product) => product.key}
                footer={
                  <tr>
                    <td className="px-3 py-2" colSpan={2}>
                      Total
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatInteger(products.reduce((sum, product) => sum + product.units, 0))}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatInr(products.reduce((sum, product) => sum + product.gross, 0))}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatInr(products.reduce((sum, product) => sum + product.discounts, 0))}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatInr(listedValue)}</td>
                  </tr>
                }
                columns={[
                  { key: "sku", header: "SKU", render: (product) => <span className="font-mono text-xs">{product.sku ?? "—"}</span> },
                  { key: "title", header: "Product", render: (product) => <span className="font-medium">{product.title ?? product.key}</span> },
                  { key: "units", header: "Units", align: "right", render: (product) => formatInteger(product.units) },
                  { key: "gross", header: "Gross", align: "right", render: (product) => formatInr(product.gross) },
                  { key: "discounts", header: "Discounts", align: "right", hideOnNarrow: true, render: (product) => formatInr(product.discounts) },
                  { key: "net", header: "Net of discounts", align: "right", render: (product) => formatInr(product.netOfDiscounts) },
                ]}
              />
            </section>
          </>
        )}

        <details className="rounded-lg border border-line bg-surface px-4 py-3 text-sm">
          <summary className="cursor-pointer font-medium">How this is calculated</summary>
          <dl className="mt-3 grid gap-x-6 gap-y-2.5 sm:grid-cols-[14rem_1fr]">
            {PRODUCT_DEFINITIONS.map(([label, definition]) => (
              <div key={label} className="contents">
                <dt className="font-medium">{label}</dt>
                <dd className="text-ink-2">{definition}</dd>
              </div>
            ))}
          </dl>
        </details>
      </div>
    </>
  );
}
