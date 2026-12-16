// The inventory an export or a report is built from, loaded ONCE per request however many sheets and notes use it (a report holds three
// inventory sheets and two notes about the stock). Product costs are in it only for someone who may see them (Profitability): a role that
// holds Inventory but not Profitability never gets what a product costs, on a screen, in a download or in a report.
import { hasAccess } from "@/lib/access/permissions";
import { loadInventory, type InventoryData } from "@/lib/inventory/data";
import type { ExportContext } from "./datasets";

const loaded = new WeakMap<ExportContext, Promise<InventoryData>>();

export function inventoryFor(ctx: ExportContext): Promise<InventoryData> {
  let found = loaded.get(ctx);
  if (!found) {
    found = loadInventory(ctx.businessId, ctx.timeZone, ctx.generatedAt, { withCosts: hasAccess(ctx.granted, "view.profitability") });
    loaded.set(ctx, found);
  }
  return found;
}
