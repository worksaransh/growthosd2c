import { parse } from "csv-parse/sync";
import { describe, expect, it } from "vitest";
import { fakeHttp } from "./fake-http";
import { CAMPAIGN_HEADERS, campaignsCsv, createGoogleAdsConnector, type GoogleAdsRow } from "./google-ads";
import { ConnectorError, type CollectContext } from "./types";

const row = (over: Partial<GoogleAdsRow> = {}): GoogleAdsRow => ({
  segments: { date: "2026-11-12" },
  campaign: { id: "77", name: "Search | Brand, India" },
  customer: { currencyCode: "INR" },
  metrics: { costMicros: "1234560000", impressions: "9000", clicks: "310", conversions: 4.5, conversionsValue: 8800.5 },
  ...over,
});
const keys = { clientId: "cid", clientSecret: "csecret-xyz", refreshToken: "rtoken-abc", loginCustomerId: "999-888-7777" };
const ctx = (over: Partial<CollectContext> = {}): CollectContext => ({ keys, account: "1234567890", cursor: {}, now: new Date("2026-11-14T10:00:00Z"), latestOrderAt: null, allowLocal: false, ...over });
const read = (csv: string) => parse(csv, { columns: true, skip_empty_lines: true }) as Record<string, string>[];

describe("campaignsCsv", () => {
  it("writes Google Ads' own columns with cost turned from micros to rupees", () => {
    const { csv, rows } = campaignsCsv([row()]);
    expect(rows).toBe(1);
    expect(Object.keys(read(csv)[0])).toEqual([...CAMPAIGN_HEADERS]);
    expect(read(csv)[0]).toMatchObject({ Day: "2026-11-12", "Campaign name": "Search | Brand, India", Cost: "1234.56", Clicks: "310", Conversions: "4.5", "Conv. value": "8800.5" });
  });
});

describe("Google Ads connector", () => {
  const answer = (call: { url: string; headers: Record<string, string>; body: unknown }) => {
    if (call.url.startsWith("https://oauth2.googleapis.com/token")) return { body: { access_token: "short-lived" } };
    return { body: { results: [row()] } };
  };

  it("trades the refresh token for an access token and reads campaigns by day with the manager header", async () => {
    const { http, calls } = fakeHttp(answer);
    const jobs = await createGoogleAdsConnector(http).collect(ctx());
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ source: "google_ads", reportType: "campaign_performance", rows: 1, cursor: "2026-11-14" });
    const search = calls.find((c) => c.url.includes("googleAds:search"))!;
    expect(search.url).toContain("/customers/1234567890/");
    expect(search.headers.authorization).toBe("Bearer short-lived");
    expect(search.headers["login-customer-id"]).toBe("9998887777");
    expect(JSON.stringify(search.body)).toContain("BETWEEN '2026-08-16' AND '2026-11-14'");
  });

  it("reads the last few days again on later syncs", async () => {
    const { http, calls } = fakeHttp(answer);
    await createGoogleAdsConnector(http).collect(ctx({ cursor: { campaigns: "2026-11-10" } }));
    expect(JSON.stringify(calls.find((c) => c.url.includes("googleAds:search"))!.body)).toContain("BETWEEN '2026-11-07'");
  });

  it("follows pages", async () => {
    let n = 0;
    const { http } = fakeHttp((call) => {
      if (call.url.includes("oauth2")) return { body: { access_token: "t" } };
      n += 1;
      return { body: n === 1 ? { results: [row()], nextPageToken: "p2" } : { results: [row({ segments: { date: "2026-11-13" } })] } };
    });
    const jobs = await createGoogleAdsConnector(http).collect(ctx());
    expect(jobs[0].rows).toBe(2);
  });

  it("refuses an account billed in another currency", async () => {
    const { http } = fakeHttp((call) => (call.url.includes("oauth2") ? { body: { access_token: "t" } } : { body: { results: [row({ customer: { currencyCode: "USD" } })] } }));
    await expect(createGoogleAdsConnector(http).collect(ctx())).rejects.toBeInstanceOf(ConnectorError);
  });

  it("says a revoked refresh token needs attention, and never shows the keys", async () => {
    const { http } = fakeHttp(() => ({ status: 400, body: { error: "invalid_grant", error_description: "Bad rtoken-abc" } }));
    const result = await createGoogleAdsConnector(http).verify(keys, "1234567890", { allowLocal: false });
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain("rtoken-abc");
    expect(JSON.stringify(result)).not.toContain("csecret-xyz");
  });

  it("names the exact Google error: a wrong secret is invalid_client", async () => {
    const { http } = fakeHttp(() => ({ status: 401, body: { error: "invalid_client", error_description: "csecret-xyz" } }));
    const result = await createGoogleAdsConnector(http).verify(keys, "1234567890", { allowLocal: false });
    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).toContain("invalid_client");
    expect(JSON.stringify(result)).not.toContain("csecret-xyz");
  });

  it("verify names the account", async () => {
    const { http } = fakeHttp((call) => (call.url.includes("oauth2") ? { body: { access_token: "t" } } : { body: { results: [{ customer: { descriptiveName: "Brand A Ads", currencyCode: "INR" } }] } }));
    const result = await createGoogleAdsConnector(http).verify(keys, "1234567890", { allowLocal: false });
    expect(result).toEqual({ ok: true, detail: "Connected to the Google Ads account Brand A Ads (INR)." });
  });
});
