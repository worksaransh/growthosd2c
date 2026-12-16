// Google Ads, read through the Google Ads API with an OAuth refresh token (read-only: the "adwords" scope only reads what the signed-in login can open).
// What it says is written as the file Google Ads' own campaign report is (campaigns by Day), so the importer that already reads that reads this too.
import { toCsv } from "./csv";
import { realHttp, requestJson, type Http } from "./http";
import { ConnectorError, type CollectContext, type Connector, type SyncJob, type VerifyResult } from "./types";

/** Google retires old API versions after about a year; set GOOGLE_ADS_API_VERSION to move to a newer one without a code change. */
export const GOOGLE_ADS_API_VERSION = process.env.GOOGLE_ADS_API_VERSION?.trim() || "v22";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REREAD_DAYS = 3; // Google restates recent days (late conversions), so each sync reads the last few again.
const FIRST_DAYS = 90;
const DAY = 86_400_000;
const MAX_PAGES = 100;
const PAGE_SIZE = 10_000;

export const CAMPAIGN_HEADERS = ["Day", "Campaign name", "Campaign ID", "Currency", "Cost", "Impressions", "Clicks", "Conversions", "Conv. value"] as const;

export type GoogleAdsRow = {
  segments?: { date?: string };
  campaign?: { id?: string; name?: string };
  customer?: { currencyCode?: string };
  metrics?: { costMicros?: string | number; impressions?: string | number; clicks?: string | number; conversions?: number | string; conversionsValue?: number | string };
};

const num = (value: string | number | undefined): string => (value === undefined || value === null || value === "" ? "" : String(value));
/** Google reports money in millionths of the currency. */
const rupees = (micros: string | number | undefined): string => (micros === undefined || micros === "" ? "" : (Number(micros) / 1_000_000).toFixed(2));

export function campaignsCsv(rows: readonly GoogleAdsRow[]): { csv: string; rows: number } {
  const body = rows.map((r) => [
    r.segments?.date ?? "",
    r.campaign?.name ?? "",
    r.campaign?.id ?? "",
    r.customer?.currencyCode ?? "",
    rupees(r.metrics?.costMicros),
    num(r.metrics?.impressions),
    num(r.metrics?.clicks),
    num(r.metrics?.conversions),
    num(r.metrics?.conversionsValue),
  ]);
  return { csv: toCsv(CAMPAIGN_HEADERS, body), rows: body.length };
}

const day = (date: Date) => date.toISOString().slice(0, 10);
const query = (since: string, until: string) =>
  `SELECT segments.date, campaign.id, campaign.name, customer.currency_code, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions, metrics.conversions_value FROM campaign WHERE segments.date BETWEEN '${since}' AND '${until}'`;

export function createGoogleAdsConnector(http: Http = realHttp): Connector {
  /** A short-lived access token from the refresh token. It is never stored. */
  async function accessToken(keys: Record<string, string>): Promise<string> {
    const body = new URLSearchParams({ client_id: keys.clientId ?? "", client_secret: keys.clientSecret ?? "", refresh_token: keys.refreshToken ?? "", grant_type: "refresh_token" }).toString();
    let response: Response;
    try {
      response = await http.fetch(TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
    } catch {
      throw new ConnectorError("Google sign-in couldn't be reached. Check the internet connection and try again.");
    }
    let reply: { access_token?: string; error?: string } = {};
    try {
      reply = (await response.json()) as typeof reply;
    } catch {
      /* not JSON */
    }
    if (!response.ok) {
      // Only Google's short error code is shown, never anything that could carry a key.
      const code = typeof reply.error === "string" ? reply.error.replace(/[^a-z_]/g, "") : "";
      if (code === "invalid_client") throw new ConnectorError("Google doesn't recognise the OAuth client ID and secret together (error invalid_client). The secret is probably wrong or was filled in by the browser's saved password. Paste the secret from Google Cloud (Add secret if you don't have it).", true);
      if (code === "invalid_grant") throw new ConnectorError("Google refused the refresh token (error invalid_grant). It was made with a different client ID/secret, was revoked, or expired. Make a new one in the OAuth Playground using this same client ID and secret.", true);
      if (code === "unauthorized_client") throw new ConnectorError("This OAuth client isn't allowed to use the Google Ads scope (error unauthorized_client). Make the refresh token again with the scope https://www.googleapis.com/auth/adwords.", true);
      throw new ConnectorError(`Google sign-in refused the keys (HTTP ${response.status}${code ? `, ${code}` : ""}).`, response.status < 500);
    }
    if (!reply.access_token) throw new ConnectorError("Google didn't give an access token. Check the OAuth client ID, secret and refresh token.", true);
    return reply.access_token;
  }

  const headers = (token: string, keys: Record<string, string>) => ({
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    ...(keys.developerToken ? { "developer-token": keys.developerToken } : {}),
    ...(keys.loginCustomerId ? { "login-customer-id": keys.loginCustomerId.replace(/\D/g, "") } : {}),
  });

  const search = (account: string, token: string, keys: Record<string, string>, gaql: string, pageToken?: string) =>
    requestJson(
      `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}/customers/${account}/googleAds:search`,
      { method: "POST", headers: headers(token, keys), body: JSON.stringify({ query: gaql, pageSize: PAGE_SIZE, ...(pageToken ? { pageToken } : {}) }) },
      http,
      keys,
      "Google Ads",
    ) as Promise<{ results?: GoogleAdsRow[]; nextPageToken?: string }>;

  return {
    source: "google_ads",

    async verify(keys, account): Promise<VerifyResult> {
      try {
        const token = await accessToken(keys);
        const reply = await search(account, token, keys, "SELECT customer.descriptive_name, customer.currency_code FROM customer LIMIT 1");
        const customer = (reply.results?.[0] as { customer?: { descriptiveName?: string; currencyCode?: string } } | undefined)?.customer;
        if (customer?.currencyCode && customer.currencyCode.toUpperCase() !== "INR") {
          return { ok: false, error: `This Google Ads account is billed in ${customer.currencyCode.toUpperCase()}. The app only handles rupees, so its spend can't be read without mixing currencies.` };
        }
        return { ok: true, detail: `Connected to the Google Ads account ${customer?.descriptiveName ?? account}${customer?.currencyCode ? ` (${customer.currencyCode})` : ""}.` };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : "Google Ads couldn't be reached." };
      }
    },

    async collect(context: CollectContext): Promise<SyncJob[]> {
      const { keys, account, cursor, now } = context;
      const since = cursor.campaigns ? new Date(new Date(`${cursor.campaigns}T00:00:00Z`).getTime() - REREAD_DAYS * DAY) : new Date(now.getTime() - FIRST_DAYS * DAY);
      const until = day(now);
      const token = await accessToken(keys);
      const rows: GoogleAdsRow[] = [];
      let pageToken: string | undefined;
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const reply = await search(account, token, keys, query(day(since), until), pageToken);
        rows.push(...(reply.results ?? []));
        pageToken = reply.nextPageToken;
        if (!pageToken) break;
      }
      if (pageToken) throw new ConnectorError("Google Ads returned more pages of results than one sync reads. Import the older days from a file, then sync again.");
      const foreign = rows.find((r) => r.customer?.currencyCode && r.customer.currencyCode.toUpperCase() !== "INR");
      if (foreign) throw new ConnectorError(`Google Ads reports this account's spend in ${foreign.customer?.currencyCode}. The app only handles rupees, so nothing was imported.`, true);
      const csv = campaignsCsv(rows);
      return [{ report: "campaigns", source: "google_ads", reportType: "campaign_performance", label: "campaigns by day", csv: csv.csv, rows: csv.rows, cursor: until }];
    },
  };
}

export const googleAdsConnector = createGoogleAdsConnector();
