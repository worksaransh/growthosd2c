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
  source: "shopify" | "meta_ads";
  reportType: string;
  /** For the file's name in Import History. */
  label: string;
  csv: string;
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
