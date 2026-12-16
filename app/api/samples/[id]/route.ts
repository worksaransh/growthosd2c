import { apiUser, assertCanImport, errorResponse } from "@/lib/imports/api";
import { ImportError } from "@/lib/imports/errors";
import { generateAds, googleCsv, metaCsv, rollUpToCampaigns } from "@/lib/samples/ads";
import { sampleFileById } from "@/lib/samples/files";
import { generatePayu, refundsCsv, settlementsCsv, transactionsCsv } from "@/lib/samples/payu";
import { productsCsv } from "@/lib/samples/products";
import { generateShipments, prozoCsv } from "@/lib/samples/prozo";
import { generateStock, lastOrderDay, prozoStockCsv, shopifyInventoryCsv } from "@/lib/samples/stock";
import { generateOrders, shopifyCsv } from "@/lib/samples/shopify";

export const runtime = "nodejs";

// The sample files are the same every time, so each is built once per server process.
const BUILDERS: Record<string, () => string> = {
  "shopify-orders": () => shopifyCsv(generateOrders().orders),
  "shopify-products": () => productsCsv(),
  "meta-campaigns": () => metaCsv(rollUpToCampaigns(generateAds().meta), "campaign"),
  "meta-ad-sets": () => metaCsv(generateAds().meta, "ad_set"),
  "google-campaigns": () => googleCsv(generateAds().google),
  "shopify-inventory": () => shopifyInventoryCsv(generateStock(generateOrders().orders)),
  "prozo-stock": () => {
    const { orders } = generateOrders();
    return prozoStockCsv(generateStock(orders), lastOrderDay(orders));
  },
  "prozo-shipments": () => prozoCsv(generateShipments(generateOrders().orders).shipments),
  "payu-transactions": () => transactionsCsv(generatePayu(generateOrders().orders).transactions),
  "payu-refunds": () => refundsCsv(generatePayu(generateOrders().orders).refunds),
  "payu-settlement": () => settlementsCsv(generatePayu(generateOrders().orders).settlements),
};
const built = new Map<string, string>();

/** A sample file to try the Import Center with: made-up data, named SAMPLE-..., for anyone who may import that source. */
export async function GET(_request: Request, ctx: RouteContext<"/api/samples/[id]">) {
  try {
    const user = await apiUser();
    const { id } = await ctx.params;
    const file = sampleFileById(id);
    const build = file ? BUILDERS[file.id] : undefined;
    if (!file || !build) throw new ImportError(404, "That sample file doesn't exist.");
    assertCanImport(user, file.source);

    let content = built.get(file.id);
    if (content === undefined) {
      content = build();
      built.set(file.id, content);
    }
    return new Response(content, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${file.fileName}"`,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
