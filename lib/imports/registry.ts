import { GOOGLE_CAMPAIGNS, META_ADS, META_AD_SETS, META_CAMPAIGNS } from "./definitions/ads";
import { PAYU_REFUNDS, PAYU_SETTLEMENT, PAYU_TRANSACTIONS } from "./definitions/payu";
import { DELHIVERY_SHIPMENTS, SHIPROCKET_SHIPMENTS } from "./definitions/courier-shipments";
import { PROZO_NDR } from "./definitions/prozo-ndr";
import { PROZO_SHIPMENTS } from "./definitions/prozo-shipments";
import { SHOPIFY_ORDERS } from "./definitions/shopify-orders";
import { SHOPIFY_PRODUCTS } from "./definitions/shopify-products";
import { PROZO_STOCK, SHOPIFY_INVENTORY } from "./definitions/stock";
import type { ImportDefinition, ImportSource } from "./types";

// One entry per (source, report type) the app knows how to interpret. Each importer milestone adds
// its definitions here. Anything not listed is still accepted and stored in the raw layer.
const DEFINITIONS: ImportDefinition[] = [SHOPIFY_ORDERS, SHOPIFY_PRODUCTS, META_CAMPAIGNS, META_AD_SETS, META_ADS, GOOGLE_CAMPAIGNS, PROZO_SHIPMENTS, SHIPROCKET_SHIPMENTS, DELHIVERY_SHIPMENTS, PROZO_NDR, PROZO_STOCK, SHOPIFY_INVENTORY, PAYU_TRANSACTIONS, PAYU_REFUNDS, PAYU_SETTLEMENT];

export function listDefinitions(): ImportDefinition[] {
  return DEFINITIONS;
}

/** The sources with at least one importer that loads records into the dashboards. Files from any other source are only stored. */
export function sourcesWithImporter(): ReadonlySet<ImportSource> {
  return new Set(DEFINITIONS.filter((def) => def.normalize).map((def) => def.source));
}

export function getDefinition(source: ImportSource, reportType: string): ImportDefinition | null {
  return DEFINITIONS.find((def) => def.source === source && def.reportType === reportType) ?? null;
}
