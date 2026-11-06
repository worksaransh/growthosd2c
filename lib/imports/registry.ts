import { GOOGLE_CAMPAIGNS, META_ADS, META_AD_SETS, META_CAMPAIGNS } from "./definitions/ads";
import { SHOPIFY_ORDERS } from "./definitions/shopify-orders";
import type { ImportDefinition, ImportSource } from "./types";

// One entry per (source, report type) the app knows how to interpret. Each importer milestone adds
// its definitions here. Anything not listed is still accepted and stored in the raw layer.
const DEFINITIONS: ImportDefinition[] = [SHOPIFY_ORDERS, META_CAMPAIGNS, META_AD_SETS, META_ADS, GOOGLE_CAMPAIGNS];

export function listDefinitions(): ImportDefinition[] {
  return DEFINITIONS;
}

export function getDefinition(source: ImportSource, reportType: string): ImportDefinition | null {
  return DEFINITIONS.find((def) => def.source === source && def.reportType === reportType) ?? null;
}
