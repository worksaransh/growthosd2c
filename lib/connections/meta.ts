// Meta Ads, read through the Marketing API's insights with a system user's read-only token. What it says is written as the file Ads Manager's own
// export is (campaigns by Day), so the importer that already reads that reads this too.
import { toCsv } from "./csv";
import { realHttp, requestJson, type Http } from "./http";
import { ConnectorError, type CollectContext, type Connector, type SyncJob, type VerifyResult } from "./types";

export const META_API_VERSION = "v23.0";

const FIELDS = "date_start,campaign_id,campaign_name,account_currency,spend,impressions,reach,inline_link_clicks,actions,action_values";
/** Meta restates recent days (late conversions, refunds), so every sync reads the last few days again; the importer replaces those days in place. */
const REREAD_DAYS = 3;
/** The first time: three months back. */
const FIRST_DAYS = 90;
const DAY = 86_400_000;
const MAX_PAGES = 200;

type Action = { action_type: string; value: string };
export type InsightRow = {
  date_start: string;
  campaign_id: string;
  campaign_name: string;
  account_currency?: string;
  spend?: string;
  impressions?: string;
  reach?: string;
  inline_link_clicks?: string;
  actions?: Action[];
  action_values?: Action[];
};

/** Meta reports a purchase under several names depending on how it was tracked; the first one present is used (never two added together). */
const PURCHASE_TYPES = ["omni_purchase", "purchase", "offsite_conversion.fb_pixel_purchase"];
const purchase = (list: Action[] | undefined): string => {
  for (const type of PURCHASE_TYPES) {
    const found = list?.find((entry) => entry.action_type === type);
    if (found) return found.value;
  }
  return "";
};

export const CAMPAIGN_HEADERS = ["Day", "Campaign name", "Campaign ID", "Currency", "Amount spent", "Impressions", "Reach", "Link clicks", "Purchases", "Purchases conversion value"] as const;

export function campaignsCsv(rows: readonly InsightRow[]): { csv: string; rows: number } {
  const body = rows.map((row) => [
    row.date_start,
    row.campaign_name,
    row.campaign_id,
    row.account_currency ?? "",
    row.spend ?? "",
    row.impressions ?? "",
    row.reach ?? "",
    row.inline_link_clicks ?? "",
    purchase(row.actions),
    purchase(row.action_values),
  ]);
  return { csv: toCsv(CAMPAIGN_HEADERS, body), rows: body.length };
}

const base = (account: string, allowLocal: boolean) => (allowLocal && /^\d+$/.test(account) && process.env.D2C_META_BASE ? process.env.D2C_META_BASE : "https://graph.facebook.com");
const day = (date: Date) => date.toISOString().slice(0, 10);

type Paged<T> = { data?: T[]; paging?: { next?: string }; error?: { message?: string } };

export function createMetaConnector(http: Http = realHttp): Connector {
  const get = (url: string, token: string, keys: Record<string, string>) => requestJson(url, { headers: { Authorization: `Bearer ${token}` } }, http, keys, "Meta");

  return {
    source: "meta_ads",

    async verify(keys, account, { allowLocal }): Promise<VerifyResult> {
      try {
        const body = (await get(`${base(account, allowLocal)}/${META_API_VERSION}/act_${account}?fields=name,currency,account_status`, keys.accessToken, keys)) as { name?: string; currency?: string };
        if (body.currency && body.currency.toUpperCase() !== "INR") {
          return { ok: false, error: `This ad account is billed in ${body.currency.toUpperCase()}. The app only handles rupees (nothing converts currencies), so its spend can't be read without mixing currencies.` };
        }
        return { ok: true, detail: `Connected to the ad account ${body.name ?? account}${body.currency ? ` (${body.currency})` : ""}.` };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : "Meta couldn't be reached." };
      }
    },

    async collect(context: CollectContext): Promise<SyncJob[]> {
      const { keys, account, cursor, now, allowLocal } = context;
      const since = cursor.campaigns ? new Date(new Date(`${cursor.campaigns}T00:00:00Z`).getTime() - REREAD_DAYS * DAY) : new Date(now.getTime() - FIRST_DAYS * DAY);
      const until = day(now);
      const range = encodeURIComponent(JSON.stringify({ since: day(since), until }));
      let url: string | undefined = `${base(account, allowLocal)}/${META_API_VERSION}/act_${account}/insights?level=campaign&time_increment=1&fields=${FIELDS}&time_range=${range}&limit=500`;
      const rows: InsightRow[] = [];
      for (let page = 0; url && page < MAX_PAGES; page += 1) {
        const body = (await get(url, keys.accessToken, keys)) as Paged<InsightRow>;
        rows.push(...(body.data ?? []));
        url = body.paging?.next;
      }
      if (url) throw new ConnectorError("Meta returned more pages of results than one sync reads. Import the older days from a file, then sync again.");
      const foreign = rows.find((row) => row.account_currency && row.account_currency.toUpperCase() !== "INR");
      if (foreign) throw new ConnectorError(`Meta reports this account's spend in ${foreign.account_currency}. The app only handles rupees, so nothing was imported.`, true);
      const csv = campaignsCsv(rows);
      return [{ report: "campaigns", source: "meta_ads", reportType: "campaign_performance", label: "campaigns by day", csv: csv.csv, rows: csv.rows, cursor: until }];
    },
  };
}

export const metaConnector = createMetaConnector();
