// Loads sample Meta and Google reports through the real pipeline, then asks the marketing metrics for several periods and
// compares every figure with the totals worked out independently from the generated rows.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { adsTruth, generateAds, googleCsv, metaCsv, rollUpToCampaigns, type AdRow } from "@/lib/samples/ads";
import { toCsv } from "@/lib/samples/csv";
import { createTenant, importFile, type Tenant } from "@/tests/db/harness";
import { adCoverage, adsByCampaign, adsByChannel, adsByDay, adsSummary } from "./marketing";

const { meta, google } = generateAds();
const metaCampaigns = rollUpToCampaigns(meta);
const FIRST = "2026-08-03";
const LAST = "2026-10-31";

const PERIODS = [
  ["the whole sample", FIRST, LAST],
  ["October", "2026-10-01", "2026-10-31"],
  ["September", "2026-09-01", "2026-09-30"],
  ["a single day", "2026-10-15", "2026-10-15"],
  ["a week", "2026-10-05", "2026-10-11"],
  ["a range that starts before the data does", "2026-06-01", "2026-08-10"],
  ["a range after the data ends", "2026-11-01", "2026-11-30"],
] as const;

const between = (rows: readonly AdRow[], from: string, to: string) => rows.filter((row) => row.date >= from && row.date <= to);

describe("marketing metrics, with a campaign imported at two depths", () => {
  let tenant: Tenant;

  beforeAll(async () => {
    tenant = await createTenant("marketing-metrics");
    // The same Meta spend arrives twice: as ad sets, and again as campaigns. It must be counted once.
    await importFile(tenant, { source: "meta_ads", reportType: "ad_set_performance", fileName: "SAMPLE-meta-ad-sets.csv", content: metaCsv(meta, "ad_set") });
    await importFile(tenant, { source: "meta_ads", reportType: "campaign_performance", fileName: "SAMPLE-meta-campaigns.csv", content: metaCsv(metaCampaigns, "campaign") });
    await importFile(tenant, { source: "google_ads", reportType: "campaign_performance", fileName: "SAMPLE-google-campaigns.csv", content: googleCsv(google) });
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  describe.each(PERIODS)("%s", (_name, from, to) => {
    const range = { from, to };
    const metaTruth = adsTruth(metaCampaigns, from, to);
    const googleTruth = adsTruth(google, from, to);

    it("counts Meta once, not once per depth", async () => {
      const got = await adsSummary(tenant.businessId, range, ["meta"]);
      expect(got.spend).toBeCloseTo(metaTruth.spend, 2);
      expect(got.impressions).toBe(metaTruth.impressions);
      expect(got.clicks).toBe(metaTruth.clicks);
      if (metaTruth.days === 0) {
        expect(got).toMatchObject({ spend: 0, conversions: null, conversionValue: null, days: 0, campaigns: 0 });
        return;
      }
      expect(got.conversions).toBeCloseTo(metaTruth.conversions, 2);
      expect(got.conversionValue).toBeCloseTo(metaTruth.conversionValue, 2);
      expect(got.days).toBe(metaTruth.days);
      expect(got.campaigns).toBe(Object.keys(metaTruth.byCampaign).length);
    });

    it("matches Google's figures, with its fractional conversions", async () => {
      const got = await adsSummary(tenant.businessId, range, ["google"]);
      expect(got.spend).toBeCloseTo(googleTruth.spend, 2);
      expect(got.clicks).toBe(googleTruth.clicks);
      if (googleTruth.days > 0) expect(got.conversions).toBeCloseTo(googleTruth.conversions, 2);
    });

    it("adds the channels together, and splits them again", async () => {
      const both = await adsSummary(tenant.businessId, range);
      expect(both.spend).toBeCloseTo(metaTruth.spend + googleTruth.spend, 2);
      expect(both.impressions).toBe(metaTruth.impressions + googleTruth.impressions);
      const split = await adsByChannel(tenant.businessId, range);
      expect(split.meta.spend + split.google.spend).toBeCloseTo(both.spend, 2);
    });

    it("adds up day by day, with no gaps, and each day matches", async () => {
      const days = await adsByDay(tenant.businessId, range);
      const expectedDays = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
      expect(days).toHaveLength(expectedDays);
      expect(days.reduce((sum, day) => sum + day.spend, 0)).toBeCloseTo(metaTruth.spend + googleTruth.spend, 1);
      for (const day of days.slice(0, 5)) {
        const expected = adsTruth([...metaCampaigns, ...google], day.day, day.day);
        expect(day.spend).toBeCloseTo(expected.spend, 2);
        expect(day.clicks).toBe(expected.clicks);
      }
    });

    it("gives each campaign its own figures, biggest spend first", async () => {
      const rows = await adsByCampaign(tenant.businessId, range, ["meta"]);
      expect(rows).toHaveLength(Object.keys(metaTruth.byCampaign).length);
      for (const row of rows) {
        const campaign = await db.campaign.findUniqueOrThrow({ where: { id: row.id } });
        const expected = metaTruth.byCampaign[campaign.externalCampaignId];
        expect(row.spend).toBeCloseTo(expected.spend, 2);
        expect(row.clicks).toBe(expected.clicks);
      }
      expect(rows.map((row) => row.spend)).toEqual([...rows.map((row) => row.spend)].sort((a, b) => b - a));
    });
  });

  it("knows which days it has figures for", async () => {
    expect(await adCoverage(tenant.businessId)).toEqual({ from: FIRST, to: LAST, gaps: [] });
    expect(await adCoverage(tenant.businessId, ["meta"])).toEqual({ from: FIRST, to: LAST, gaps: [] });
  });

  it("knows when a business has no ad figures at all", async () => {
    const other = await createTenant("marketing-empty");
    try {
      expect(await adCoverage(other.businessId)).toBeNull();
      expect(await adsSummary(other.businessId, { from: FIRST, to: LAST })).toMatchObject({ spend: 0, conversions: null, days: 0 });
    } finally {
      await other.dispose();
    }
  });
});

describe("marketing metrics, when each day is only known at one depth", () => {
  let tenant: Tenant;
  // Days 1-40 as ad sets only, days 41-90 as campaigns only, with a few days in both.
  const adSetDays = (rows: readonly AdRow[]) => between(rows, FIRST, "2026-09-11");
  const campaignDays = (rows: readonly AdRow[]) => between(rows, "2026-09-05", LAST);

  beforeAll(async () => {
    tenant = await createTenant("marketing-mixed");
    await importFile(tenant, { source: "meta_ads", reportType: "ad_set_performance", fileName: "SAMPLE-meta-ad-sets.csv", content: metaCsv(adSetDays(meta), "ad_set") });
    await importFile(tenant, { source: "meta_ads", reportType: "campaign_performance", fileName: "SAMPLE-meta-campaigns.csv", content: metaCsv(campaignDays(metaCampaigns), "campaign") });
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("uses the ad sets for the days only they cover, the campaigns for the rest, and never both for a day", async () => {
    const truth = adsTruth(metaCampaigns, FIRST, LAST);
    const got = await adsSummary(tenant.businessId, { from: FIRST, to: LAST }, ["meta"]);
    expect(got.spend).toBeCloseTo(truth.spend, 2);
    expect(got.clicks).toBe(truth.clicks);
    expect(got.days).toBe(truth.days);
  });
});

describe("marketing metrics, when a platform doesn't say what it got", () => {
  let tenant: Tenant;

  beforeAll(async () => {
    tenant = await createTenant("marketing-unreported");
    // Meta reports purchases and their value; the Google file has only cost, impressions and clicks.
    await importFile(tenant, { source: "meta_ads", reportType: "campaign_performance", fileName: "SAMPLE-meta-campaigns.csv", content: metaCsv(metaCampaigns, "campaign") });
    const header = ["Day", "Campaign", "Cost", "Impressions", "Clicks"];
    const rows = google.map((row) => [row.date, row.campaign, row.spend.toFixed(2), String(row.impressions), String(row.clicks)]);
    await importFile(tenant, { source: "google_ads", reportType: "campaign_performance", fileName: "SAMPLE-google-no-conversions.csv", content: toCsv(header, rows) });
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("keeps 'not reported' as null, not zero", async () => {
    const got = await adsSummary(tenant.businessId, { from: FIRST, to: LAST }, ["google"]);
    expect(got.spend).toBeGreaterThan(0);
    expect(got.conversions).toBeNull();
    expect(got.conversionValue).toBeNull();
    expect(got.spendWithValue).toBe(0);
  });

  it("works a ROAS out over only the spend that came with a claim", async () => {
    const both = await adsSummary(tenant.businessId, { from: FIRST, to: LAST });
    const metaTruth = adsTruth(metaCampaigns, FIRST, LAST);
    const googleTruth = adsTruth(google, FIRST, LAST);
    expect(both.spend).toBeCloseTo(metaTruth.spend + googleTruth.spend, 2);
    expect(both.conversionValue).toBeCloseTo(metaTruth.conversionValue, 2); // only Meta claimed anything
    expect(both.spendWithValue).toBeCloseTo(metaTruth.spend, 2); // so only Meta's spend is the base for the ROAS
  });
});
