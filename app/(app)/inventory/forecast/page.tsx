import { InventoryPage } from "@/features/inventory/InventoryPage";
import { Forecast } from "@/features/inventory/StockViews";

export default function ForecastPage(props: PageProps<"/inventory/forecast">) {
  return <InventoryPage path="/inventory/forecast" searchParams={props.searchParams} exportIds={["stock-forecast"]} render={(data) => <Forecast data={data} />} />;
}
