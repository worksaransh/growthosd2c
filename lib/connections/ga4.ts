// Google Analytics 4, read through the Analytics Data API with a service account (read-only: the account is added to the property as a Viewer).
// What it says is written as a daily traffic file (day by channel), ready for an importer. Registered in connectors.ts. There is no
// importer for it: the rows are kept in their own table (lib/traffic/store.ts) and replaced day by day on every sync.
import { createSign } from "node:crypto";
import { toCsv } from "./csv";
import { realHttp, requestJson, type Http } from "./http";
import { ConnectorError, type CollectContext, type Connector, type SyncJob, type VerifyResult } from "./types";

const SCOPE = "https://www.googleapis.com/auth/analytics.readonly";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const DATA_URL = "https://analyticsdata.googleapis.com/v1beta";
/** GA4 settles a day's numbers for about two days, so each sync reads the last few days again; the importer replaces those days in place. */
const REREAD_DAYS = 3;
const FIRST_DAYS = 90;
const DAY = 86_400_000;
const PAGE = 10_000;
const MAX_PAGES = 50;

export const TRAFFIC_HEADERS = ["Day", "Channel", "Sessions", "Users", "Engaged sessions", "Purchases", "Purchase revenue", "Currency"] as const;

type ServiceAccount = { client_email: string; private_key: string };

/** The JSON file Google gave, checked: it has to name the account and carry its private key. */
export function parseServiceAccount(json: string): ServiceAccount {
  let parsed: Partial<ServiceAccount>;
  try {
    parsed = JSON.parse(json) as Partial<ServiceAccount>;
  } catch {
    throw new ConnectorError("The service account key isn't the JSON file Google gave you. Paste the whole contents of that file.", true);
  }
  if (!parsed.client_email || !parsed.private_key) throw new ConnectorError("The service account key is missing its email or private key. Paste the whole JSON file.", true);
  return { client_email: parsed.client_email, private_key: parsed.private_key };
}

const b64 = (value: string | Buffer) => Buffer.from(value).toString("base64url");

/** The signed request Google exchanges for a one-hour access token. */
export function signedAssertion(account: ServiceAccount, nowSeconds: number): string {
  const head = b64(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64(JSON.stringify({ iss: account.client_email, scope: SCOPE, aud: TOKEN_URL, iat: nowSeconds, exp: nowSeconds + 3600 }));
  const signature = createSign("RSA-SHA256").update(`${head}.${claims}`).sign(account.private_key);
  return `${head}.${claims}.${b64(signature)}`;
}

type Report = {
  rows?: { dimensionValues?: { value?: string }[]; metricValues?: { value?: string }[] }[];
  rowCount?: number;
  metadata?: { currencyCode?: string; timeZone?: string };
};

export type TrafficRow = { day: string; channel: string; sessions: string; users: string; engaged: string; purchases: string; revenue: string; currency: string };

/** GA4 writes a date as 20261112. */
const isoDay = (value: string) => (/^\d{8}$/.test(value) ? `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6)}` : value);
const dayOf = (date: Date) => date.toISOString().slice(0, 10);

export function trafficCsv(rows: readonly TrafficRow[]): { csv: string; rows: number } {
  const body = rows.map((r) => [r.day, r.channel, r.sessions, r.users, r.engaged, r.purchases, r.revenue, r.currency]);
  return { csv: toCsv(TRAFFIC_HEADERS, body), rows: body.length };
}

export function createGa4Connector(http: Http = realHttp, clock: () => number = () => Date.now()): Connector {
  async function token(keys: Record<string, string>): Promise<string> {
    const account = parseServiceAccount(keys.serviceAccountJson ?? "");
    const form = new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: signedAssertion(account, Math.floor(clock() / 1000)) });
    const body = (await requestJson(TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form.toString() }, http, keys, "Google")) as { access_token?: string };
    if (!body.access_token) throw new ConnectorError("Google didn't give an access token for this service account.", true);
    return body.access_token;
  }

  const report = (property: string, accessToken: string, payload: unknown, keys: Record<string, string>) =>
    requestJson(`${DATA_URL}/properties/${property}:runReport`, { method: "POST", headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" }, body: JSON.stringify(payload) }, http, keys, "Google Analytics") as Promise<Report>;

  return {
    source: "ga4",

    async verify(keys, property): Promise<VerifyResult> {
      try {
        const out = await report(property, await token(keys), { dateRanges: [{ startDate: "yesterday", endDate: "yesterday" }], metrics: [{ name: "sessions" }], limit: 1 }, keys);
        const currency = out.metadata?.currencyCode;
        if (currency && currency.toUpperCase() !== "INR") {
          return { ok: false, error: `This property reports revenue in ${currency.toUpperCase()}. The app only handles rupees, so it can't be read without mixing currencies.` };
        }
        return { ok: true, detail: `Connected to Google Analytics property ${property}${currency ? ` (${currency})` : ""}.` };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : "Google Analytics couldn't be reached." };
      }
    },

    async collect(context: CollectContext): Promise<SyncJob[]> {
      const { keys, account: property, cursor, now } = context;
      const since = cursor.traffic ? new Date(new Date(`${cursor.traffic}T00:00:00Z`).getTime() - REREAD_DAYS * DAY) : new Date(now.getTime() - FIRST_DAYS * DAY);
      const until = dayOf(now);
      const accessToken = await token(keys);
      const rows: TrafficRow[] = [];
      let currency = "";
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const out = await report(
          property,
          accessToken,
          {
            dateRanges: [{ startDate: dayOf(since), endDate: until }],
            dimensions: [{ name: "date" }, { name: "sessionDefaultChannelGroup" }],
            metrics: [{ name: "sessions" }, { name: "totalUsers" }, { name: "engagedSessions" }, { name: "ecommercePurchases" }, { name: "purchaseRevenue" }],
            limit: PAGE,
            offset: page * PAGE,
          },
          keys,
        );
        currency = out.metadata?.currencyCode ?? currency;
        if (currency && currency.toUpperCase() !== "INR") throw new ConnectorError(`This property reports revenue in ${currency.toUpperCase()}. The app only handles rupees, so nothing was imported.`, true);
        for (const r of out.rows ?? []) {
          const d = (r.dimensionValues ?? []).map((v) => v.value ?? "");
          const m = (r.metricValues ?? []).map((v) => v.value ?? "");
          rows.push({ day: isoDay(d[0] ?? ""), channel: d[1] ?? "", sessions: m[0] ?? "", users: m[1] ?? "", engaged: m[2] ?? "", purchases: m[3] ?? "", revenue: m[4] ?? "", currency: currency || "INR" });
        }
        if (rows.length >= (out.rowCount ?? rows.length) || (out.rows ?? []).length < PAGE) break;
        if (page === MAX_PAGES - 1) throw new ConnectorError("Google Analytics returned more rows than one sync reads. Narrow the period, then sync again.");
      }
      const csv = trafficCsv(rows);
      return [{ report: "traffic", source: "ga4", reportType: "web_traffic", label: "traffic by day and channel", csv: csv.csv, rows: csv.rows, cursor: until, traffic: rows }];
    },
  };
}

export const ga4Connector = createGa4Connector();
