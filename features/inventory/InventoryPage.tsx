import { Boxes } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { buttonClasses } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Notice } from "@/components/ui/Notice";
import { PageHeader } from "@/components/ui/PageHeader";
import { AccessDenied } from "@/features/access/AccessDenied";
import { PageActions } from "@/features/dashboard/PageActions";
import { importableSources, type PermissionKey } from "@/lib/access/permissions";
import { dashboardContext, type DashboardContext } from "@/lib/dashboard/context";
import { formatDate } from "@/lib/date-range";
import type { ExportId } from "@/lib/export/catalog";
import type { InventoryData } from "@/lib/inventory/data";
import { loadInventory } from "@/lib/inventory/data";
import { findModule } from "@/lib/nav";

type SearchParams = Parameters<typeof dashboardContext>[1];

type Props = {
  path: string;
  searchParams: SearchParams;
  exportIds: ExportId[];
  render: (data: InventoryData, ctx: DashboardContext) => ReactNode | Promise<ReactNode>;
};

const SOURCE_NAME: Record<string, string> = { prozo: "Prozo", shopify: "Shopify" };

/** What the Inventory screens show before any stock file has been imported: what to import, never a made-up number. */
function StockEmptyState({ granted }: { granted: ReadonlySet<PermissionKey> }) {
  const may = new Set(importableSources(granted));
  return (
    <EmptyState
      icon={Boxes}
      title="No stock count yet"
      description="Import Shopify's Inventory export or Prozo's stock report to see what is in stock, how fast each SKU sells and when it may run out. Nothing here is guessed: a screen shows figures only once a file has been imported."
      action={
        <div className="flex flex-wrap justify-center gap-2">
          {may.has("prozo") && (
            <Link href="/data/import-center?source=prozo&report=stock" className={buttonClasses("primary")}>
              Import Prozo stock report
            </Link>
          )}
          {may.has("shopify") && (
            <Link href="/data/import-center?source=shopify&report=inventory" className={buttonClasses(may.has("prozo") ? "secondary" : "primary")}>
              Import Shopify Inventory export
            </Link>
          )}
          {!may.has("prozo") && !may.has("shopify") && <p className="text-sm text-ink-2">Someone who can import Prozo or Shopify files needs to upload one.</p>}
        </div>
      }
    />
  );
}

/** Which count the figures stand on, how old it is, and the other count that is not used. */
function CountNotice({ data }: { data: InventoryData }) {
  const stock = data.stock;
  if (!stock) return null;
  const others = data.sources.filter((info) => !info.inUse);
  const old = stock.age >= 7;
  return (
    <div className="flex flex-col gap-3">
      <Notice tone={old ? "warning" : "info"} title={`Stock counted on ${formatDate(stock.asOf)}, ${stock.age === 0 ? "today" : `${stock.age} day${stock.age === 1 ? "" : "s"} ago`}`}>
        From {SOURCE_NAME[stock.source] ?? stock.source}&apos;s {stock.source === "prozo" ? "stock report" : "Inventory export"}.
        {old ? " A count a week or more old may no longer match the shelves: import a newer file." : ""}
        {others.length > 0 && (
          <>
            {" "}
            {others.map((info) => `${SOURCE_NAME[info.source] ?? info.source}'s count (${formatDate(info.asOf)}) is older and isn't used`).join("; ")}. The two counts are never added together.
          </>
        )}
      </Notice>
    </div>
  );
}

/** The title, the Import and Export buttons, the empty state when nothing is imported, and the count the screen stands on. */
export async function InventoryPage({ path, searchParams, exportIds, render }: Props) {
  const ctx = await dashboardContext(path, searchParams);
  if (!ctx) return <AccessDenied />;
  // What a product costs is shown only to people who may see profitability: for everyone else the costs are never loaded.
  const data = await loadInventory(ctx.user.businessId, ctx.timeZone, new Date(), { withCosts: ctx.granted.has("view.profitability") });
  const appModule = findModule(path)!;
  const header = (
    <PageHeader
      title={appModule.title}
      description={appModule.description}
      actions={<PageActions granted={ctx.granted} importSources={["prozo", "shopify"]} exportIds={exportIds} query="" hasData={data.stock !== null} />}
    />
  );
  if (!data.stock) {
    return (
      <>
        {header}
        <StockEmptyState granted={ctx.granted} />
      </>
    );
  }
  return (
    <>
      {header}
      <div className="flex flex-col gap-6">
        <CountNotice data={data} />
        {await render(data, ctx)}
      </div>
    </>
  );
}
