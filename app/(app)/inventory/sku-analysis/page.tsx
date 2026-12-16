import { InventoryPage } from "@/features/inventory/InventoryPage";
import { SkuAnalysis } from "@/features/inventory/StockViews";

export default function SkuAnalysisPage(props: PageProps<"/inventory/sku-analysis">) {
  return <InventoryPage path="/inventory/sku-analysis" searchParams={props.searchParams} exportIds={["sku-analysis"]} render={(data) => <SkuAnalysis data={data} />} />;
}
