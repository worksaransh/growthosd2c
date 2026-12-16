import type { ConnectionSource } from "./catalog";

/** A platform said no, or couldn't be reached. The message is written for a person and never contains a key. */
export class ConnectorError extends Error {
  constructor(
    message: string,
    /** True when trying again won't help until someone changes something (a revoked key, a missing permission). */
    readonly needsAttention = false,
  ) {
    super(message);
    this.name = "ConnectorError";
  }
}

export type VerifyResult = { ok: true; detail: string } | { ok: false; error: string };

/** One report's worth of what a platform said, written as the file its own export would be, ready for the importer. */
export type SyncJob = {
  /** Which report: "orders", "products", "inventory", "campaigns". */
  report: string;
  /** What to import it as. */
  source: "shopify" | "meta_ads" | "google_ads" | "payu" | "gokwik" | "ga4" | "clarity" | "shiprocket" | "delhivery";
  reportType: string;
  /** For the file's name in Import History. */
  label: string;
  csv: string;
  /** Each order's first and last visit, kept as rows (see lib/attribution/store.ts). */
  drafts?: import("@/lib/drafts/store").DraftRow[];
  journeys?: import("@/lib/attribution/store").JourneyRow[];
  /** Shopify's product catalog, kept as rows (see lib/catalog/store.ts). */
  catalog?: import("@/lib/catalog/store").CatalogProduct[];
  /** This report couldn't be read. The others in the same sync still go through; this one is recorded as failed with this message. */
  problem?: string;
  /** GoKwik's settlement rows, read into the payment tables (see lib/payments/gokwik.ts). */
  gokwik?: import("@/lib/payments/gokwik").GkSettlementRow[];
  /** Microsoft Clarity's rows, kept as received (see lib/clarity/store.ts). */
  clarity?: import("./clarity").ClarityRow[];
  /** For a platform whose answer is kept as rows rather than imported as a file (website traffic). */
  traffic?: { day: string; channel: string; sessions: string; users: string; engaged: string; purchases: string; revenue: string; currency: string }[];
  /** Data rows in the csv; none means nothing new, and nothing is imported. */
  rows: number;
  /** Where the cursor for this report moves to once this job's import has gone through. */
  cursor: string;
};

export type CollectContext = {
  keys: Record<string, string>;
  account: string;
  /** How far each report has been read ({ orders: "2026-11-14T05:00:00.000Z" }). */
  cursor: Record<string, string>;
  now: Date;
  /** The newest order already in this brand, which tells the first sync where to start. */
  latestOrderAt: Date | null;
  /** The parcels a courier that can only be asked about one parcel at a time should be asked about (Delhivery): the brand's open parcels and the tracking numbers on its recent orders. */
  waybills?: string[];
  /** Reaching a platform on this computer instead of the internet, for the tests only. */
  allowLocal: boolean;
};

export type Connector = {
  source: ConnectionSource;
  /** Is the key good? Says what it opens, or why it doesn't. */
  verify(keys: Record<string, string>, account: string, options: { allowLocal: boolean }): Promise<VerifyResult>;
  /** Reads what is due and returns it as files for the importer. */
  collect(context: CollectContext): Promise<SyncJob[]>;
};
