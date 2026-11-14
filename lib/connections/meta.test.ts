import { parse } from "csv-parse/sync";
import { describe, expect, it } from "vitest";
import { fakeHttp } from "./fake-http";
import { CAMPAIGN_HEADERS, META_API_VERSION, campaignsCsv, createMetaConnector, type InsightRow } from "./meta";
import { ConnectorError, type CollectContext } from "./types";

const row = (over: Partial<InsightRow> = {}): InsightRow => ({
  date_start: "2026-11-12",
  campaign_id: "120001",
  campaign_name: "Festive | Retarget, India",
  account_currency: "INR",
  spend: "1234.56",
  impressions: "20000",
  reach: "15000",
  inline_link_clicks: "420",
  actions: [
    { action_type: "link_click", value: "420" },
    { action_type: "omni_purchase", value: "9" },
    { action_type: "offsite_conversion.fb_pixel_purchase", value: "9" },
  ],
  action_values: [
    { action_type: "omni_purchase", value: "18400.00" },
    { action_type: "offsite_conversion.fb_pixel_purchase", value: "18400.00" },
  ],
  ...over,
});

const read = (csv: string) => parse(csv, { columns: true, skip_empty_lines: true }) as Record<string, string>[];

describe("campaignsCsv", () => {
  it("writes Ads Manager's own columns, with each purchase counted once", () => {
    const { csv, rows } = campaignsCsv([row()]);
    expect(rows).toBe(1);
    expect(Object.keys(read(csv)[0])).toEqual([...CAMPAIGN_HEADERS]);
    expect(read(csv)[0]).toEqual({
      Day: "2026-11-12",
      "Campaign name": "Festive | Retarget, India",
      "Campaign ID": "120001",
      Currency: "INR",
      "Amount spent": "1234.56",
      Impressions: "20000",
      Reach: "15000",
      "Link clicks": "420",
      Purchases: "9",
      "Purchases conversion value": "18400.00",
    });
  });

  it("falls back across the names Meta uses for a purchase, and leaves a day with none empty", () => {
    expect(read(campaignsCsv([row({ actions: [{ action_type: "purchase", value: "3" }], action_values: [{ action_type: "purchase", value: "700" }] })]).csv)[0]).toMatchObject({ Purchases: "3", "Purchases conversion value": "700" });
    expect(read(campaignsCsv([row({ actions: undefined, action_values: undefined })]).csv)[0]).toMatchObject({ Purchases: "", "Purchases conversion value": "" });
  });
});

const ACCOUNT = "1234567890";
const KEYS = { accessToken: "EAAB0123456789abcdef" };
const NOW = new Date("2026-11-14T10:00:00.000Z");
const context = (over: Partial<CollectContext> = {}): CollectContext => ({ keys: KEYS, account: ACCOUNT, cursor: {}, now: NOW, latestOrderAt: null, allowLocal: false, ...over });

describe("the Meta connector", () => {
  it("checks the key against the ad account", async () => {
    const { http, calls } = fakeHttp(() => ({ body: { name: "Crayola India Ads", currency: "INR", account_status: 1 } }));
    const result = await createMetaConnector(http).verify(KEYS, ACCOUNT, { allowLocal: false });
    expect(result).toEqual({ ok: true, detail: "Connected to the ad account Crayola India Ads (INR)." });
    expect(calls[0].url).toBe(`https://graph.facebook.com/${META_API_VERSION}/act_${ACCOUNT}?fields=name,currency,account_status`);
    expect(calls[0].headers.authorization).toBe(`Bearer ${KEYS.accessToken}`);
  });

  it("reports a refusal without repeating the token", async () => {
    const result = await createMetaConnector(fakeHttp(() => ({ status: 400, body: { error: { message: `Invalid OAuth access token ${KEYS.accessToken}` } } })).http).verify(KEYS, ACCOUNT, { allowLocal: false });
    expect(result).toMatchObject({ ok: false });
    expect(JSON.stringify(result)).not.toContain(KEYS.accessToken);
  });

  it("reads three months on the first run, following the pages", async () => {
    const { http, calls } = fakeHttp((call) => (call.n === 1 ? { body: { data: [row()], paging: { next: "https://graph.facebook.com/next-page" } } } : { body: { data: [row({ date_start: "2026-11-13" })] } }));
    const jobs = await createMetaConnector(http).collect(context());
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ report: "campaigns", source: "meta_ads", reportType: "campaign_performance", rows: 2, cursor: "2026-11-14" });
    expect(calls).toHaveLength(2);
    expect(calls[1].url).toBe("https://graph.facebook.com/next-page");
    const range = JSON.parse(decodeURIComponent(calls[0].url.split("time_range=")[1].split("&")[0])) as { since: string; until: string };
    expect(range).toEqual({ since: "2026-08-16", until: "2026-11-14" });
    expect(calls[0].url).toContain("level=campaign&time_increment=1");
  });

  it("later reads go back three days from the last one, because Meta restates recent days", async () => {
    const { http, calls } = fakeHttp(() => ({ body: { data: [] } }));
    const jobs = await createMetaConnector(http).collect(context({ cursor: { campaigns: "2026-11-13" } }));
    const range = JSON.parse(decodeURIComponent(calls[0].url.split("time_range=")[1].split("&")[0])) as { since: string };
    expect(range.since).toBe("2026-11-10");
    expect(jobs[0]).toMatchObject({ rows: 0, cursor: "2026-11-14" });
  });

  it("says so rather than quietly stopping when there are too many pages", async () => {
    const { http } = fakeHttp(() => ({ body: { data: [], paging: { next: "https://graph.facebook.com/again" } } }));
    const error = (await createMetaConnector(http).collect(context()).catch((caught) => caught)) as ConnectorError;
    expect(error).toBeInstanceOf(ConnectorError);
    expect(error.message).toMatch(/more pages of results/);
  });

  it("uses a local address only when allowed", async () => {
    const { http, calls } = fakeHttp(() => ({ body: { data: [] } }));
    process.env.D2C_META_BASE = "http://127.0.0.1:4011";
    try {
      await createMetaConnector(http).collect(context({ allowLocal: false }));
      await createMetaConnector(http).collect(context({ allowLocal: true }));
    } finally {
      delete process.env.D2C_META_BASE;
    }
    expect(calls[0].url.startsWith("https://graph.facebook.com/")).toBe(true);
    expect(calls[1].url.startsWith("http://127.0.0.1:4011/")).toBe(true);
  });
});

describe("the Meta connector and other currencies", () => {
  it("won't connect an ad account that isn't billed in rupees", async () => {
    const { http } = fakeHttp(() => ({ body: { name: "Overseas", currency: "USD", account_status: 1 } }));
    const result = await createMetaConnector(http).verify(KEYS, ACCOUNT, { allowLocal: false });
    expect(result).toMatchObject({ ok: false });
    expect((result as { error: string }).error).toMatch(/billed in USD/);
  });

  it("refuses to read spend that Meta reports in another currency", async () => {
    const { http } = fakeHttp(() => ({ body: { data: [row({ account_currency: "USD" })] } }));
    const error = (await createMetaConnector(http).collect(context()).catch((caught) => caught)) as ConnectorError;
    expect(error).toBeInstanceOf(ConnectorError);
    expect(error.needsAttention).toBe(true);
    expect(error.message).toMatch(/in USD/);
  });
});
