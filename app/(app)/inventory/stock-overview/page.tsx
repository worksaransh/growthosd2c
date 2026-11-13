import { InventoryPage } from "@/features/inventory/InventoryPage";
import { StockOverview } from "@/features/inventory/StockViews";

export default function StockOverviewPage(props: PageProps<"/inventory/stock-overview">) {
  return <InventoryPage path="/inventory/stock-overview" searchParams={props.searchParams} exportIds={["stock-levels"]} render={(data) => <StockOverview data={data} />} />;
}
