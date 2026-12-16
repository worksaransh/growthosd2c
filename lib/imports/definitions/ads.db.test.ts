// Pushes sample Meta and Google reports through the real import pipeline into throwaway businesses and checks what
// landed against figures computed straight from the generated rows, then that rollbacks put everything back exactly.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { adsTruth, generateAds, googleCsv, metaCsv, rollUpToCampaigns } from "@/lib/samples/ads";
import { runImport } from "@/lib/imports/jobs";
import { toCsv } from "@/lib/samples/csv";
import { dropColumn } from "@/tests/db/csv";
import { createTenant, importFile, rollback, type PipelineResult, type Tenant } from "@/tests/db/harness";

const { meta, google } = generateAds();
const metaCampaignRows = rollUpToCampaigns(meta);
const FIRST = "2026-08-03";
const LAST = "2026-10-31";

type Totals = { rows: number; spend: number; impressions: number; clicks: number; conversions: number | null; value: number | null };

async function totals(businessId: string, channel?: string, level?: string): Promise<Totals> {
  const [row] = await db.$queryRaw<Totals[]>`
    SELECT COUNT(*)::int AS rows, COALESCE(SUM(am.spend), 0)::float8 AS spend, COALESCE(SUM(am.impressions), 0)::int AS impressions,
           COALESCE(SUM(am.clicks), 0)::int AS clicks, SUM(am.conversions)::float8 AS conversions, SUM(am.conversion_value)::float8 AS value
    FROM ad_metrics am JOIN campaigns c ON c.id = am.campaign_id JOIN marketing_channels ch ON ch.id = c.channel_id
    WHERE ch.business_id = ${businessId}
      AND (${channel ?? null}::text IS NULL OR ch.name = ${channel ?? null})
      AND (${level ?? null}::text IS NULL OR am.level::text = ${level ?? null})`;
  return row;
}

const counts = async (businessId: string) => ({
  channels: await db.marketingChannel.count({ where: { businessId } }),
  campaigns: await db.campaign.count({ where: { channel: { businessId } } }),
  adSets: await db.adSet.count({ where: { campaign: { channel: { businessId } } } }),
  ads: await db.ad.count({ where: { adSet: { campaign: { channel: { businessId } } } } }),
});

describe("Meta campaign report, against the database", () => {
  let tenant: Tenant;
  let first: PipelineResult;
  const content = metaCsv(metaCampaignRows, "campaign");
  const FILE = { source: "meta_ads", reportType: "campaign_performance", fileName: "SAMPLE-meta-campaigns.csv" } as const;

  beforeAll(async () => {
    tenant = await createTenant("meta-campaigns");
    first = await importFile(tenant, { ...FILE, content });
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("loads every campaign-day as created, ignoring the whole-export Reporting starts/ends columns", () => {
    expect(first.summary.validRows).toBe(metaCampaignRows.length);
    expect(first.summary.invalidRows).toBe(0);
    expect(first.summary.imported).toMatchObject({ created: metaCampaignRows.length, updated: 0, skipped: 0 });
    expect(first.summary.dateRange).toEqual({ from: FIRST, to: LAST });
  });

  it("keeps the money, impressions, clicks and the platform's own conversion figures exact", async () => {
    const truth = adsTruth(metaCampaignRows, FIRST, LAST);
    const t = await totals(tenant.businessId, "meta", "campaign");
    expect(t.rows).toBe(metaCampaignRows.length);
    expect(t.spend).toBeCloseTo(truth.spend, 2);
    expect(t.impressions).toBe(truth.impressions);
    expect(t.clicks).toBe(truth.clicks);
    expect(t.conversions).toBeCloseTo(truth.conversions, 2);
    expect(t.value).toBeCloseTo(truth.conversionValue, 2);
  });

  it("creates the channel and a campaign for each name, with the platform's id", async () => {
    expect(await counts(tenant.businessId)).toEqual({ channels: 1, campaigns: 4, adSets: 0, ads: 0 });
    const campaign = await db.campaign.findFirstOrThrow({ where: { channel: { businessId: tenant.businessId }, name: "Company | Festive Sale" } });
    expect(campaign.externalCampaignId).toBe("120211000000104");
  });

  it("stores each figure against the right campaign and day", async () => {
    const sample = metaCampaignRows.find((row) => row.campaign === "Company | Retargeting | Site Visitors" && row.date === "2026-09-15")!;
    const metric = await db.adMetric.findFirstOrThrow({ where: { level: "campaign", date: new Date("2026-09-15T00:00:00Z"), campaign: { name: sample.campaign, channel: { businessId: tenant.businessId } } } });
    expect(Number(metric.spend)).toBeCloseTo(sample.spend, 2);
    expect(metric.impressions).toBe(sample.impressions);
    expect(metric.clicks).toBe(sample.clicks);
    expect(Number(metric.conversions)).toBe(sample.conversions);
    expect(Number(metric.conversionValue)).toBeCloseTo(sample.conversionValue, 2);
  });

  it("marks Meta Ads as having data", async () => {
    const source = await db.dataSource.findFirstOrThrow({ where: { businessId: tenant.businessId, type: "meta_ads" } });
    expect(source.lastImportAt).not.toBeNull();
  });

  describe("importing again", () => {
    // The same file with the first ten rows' spend doubled and no conversions reported, as a later export might show.
    const lines = content.split("\r\n");
    const header = lines[0].split(",");
    const spendAt = header.indexOf("Amount spent (INR)");
    const changed = [lines[0], ...lines.slice(1, 11).map((line) => line.split(",").map((cell, i) => (i === spendAt ? (Number(cell) * 2).toFixed(2) : cell)).join(",")), ...lines.slice(11)].join("\r\n");
    let before: Totals;
    let second: PipelineResult;

    it("skip_existing leaves every day alone", async () => {
      before = await totals(tenant.businessId);
      const skipped = await importFile(tenant, { ...FILE, fileName: "SAMPLE-skip.csv", content: changed, strategy: "skip_existing" });
      expect(skipped.summary.imported).toMatchObject({ created: 0, updated: 0, skipped: metaCampaignRows.length });
      expect(await totals(tenant.businessId)).toEqual(before);
    });

    it("update_existing replaces the days in place, without duplicates", async () => {
      second = await importFile(tenant, { ...FILE, fileName: "SAMPLE-changed.csv", content: changed, strategy: "update_existing" });
      expect(second.summary.imported).toMatchObject({ created: 0, updated: metaCampaignRows.length });
      const after = await totals(tenant.businessId);
      expect(after.rows).toBe(before.rows);
      const extra = metaCampaignRows.slice(0, 10).reduce((sum, row) => sum + row.spend, 0);
      expect(after.spend).toBeCloseTo(before.spend + extra, 1);
    });

    it("rolling that import back puts every day exactly as it was", async () => {
      await rollback(tenant, second.importId);
      expect(await totals(tenant.businessId)).toEqual(before);
      expect(await db.importEffect.count({ where: { importId: second.importId } })).toBe(0);
    });
  });

  it("rolling the first import back removes every day, campaign and the channel it created", async () => {
    await rollback(tenant, first.importId);
    expect(await totals(tenant.businessId)).toMatchObject({ rows: 0, spend: 0 });
    expect(await counts(tenant.businessId)).toEqual({ channels: 0, campaigns: 0, adSets: 0, ads: 0 });
    expect(await db.importEffect.count({ where: { importId: first.importId } })).toBe(0);
    expect((await db.import.findUniqueOrThrow({ where: { id: first.importId } })).status).toBe("rolled_back");
  });
});

describe("Meta ad set report, against the database", () => {
  let tenant: Tenant;
  let adSets: PipelineResult;

  beforeAll(async () => {
    tenant = await createTenant("meta-ad-sets");
    adSets = await importFile(tenant, { source: "meta_ads", reportType: "ad_set_performance", fileName: "SAMPLE-meta-ad-sets.csv", content: metaCsv(meta, "ad_set") });
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("creates a campaign and an ad set for each, and a row per ad set and day", async () => {
    expect(adSets.summary.imported).toMatchObject({ created: meta.length, updated: 0, skipped: 0 });
    expect(await counts(tenant.businessId)).toEqual({ channels: 1, campaigns: 4, adSets: 8, ads: 0 });
    const t = await totals(tenant.businessId, "meta", "ad_set");
    const truth = adsTruth(meta, FIRST, LAST);
    expect(t.rows).toBe(meta.length);
    expect(t.spend).toBeCloseTo(truth.spend, 2);
    expect(t.clicks).toBe(truth.clicks);
  });

  it("gives every row its campaign as well as its ad set, so a campaign's figures can be found at any depth", async () => {
    const orphans = await db.adMetric.count({ where: { campaignId: null, adSet: { campaign: { channel: { businessId: tenant.businessId } } } } });
    expect(orphans).toBe(0);
  });

  it("keeps a campaign that a campaign-level import found already there, when only the ad set import is rolled back", async () => {
    const campaignLevel = await importFile(tenant, { source: "meta_ads", reportType: "campaign_performance", fileName: "SAMPLE-meta-campaigns.csv", content: metaCsv(metaCampaignRows, "campaign") });
    expect(campaignLevel.summary.imported).toMatchObject({ created: metaCampaignRows.length });
    expect(await counts(tenant.businessId)).toEqual({ channels: 1, campaigns: 4, adSets: 8, ads: 0 }); // the campaigns were found, not made again

    await rollback(tenant, adSets.importId);
    expect(await totals(tenant.businessId, "meta", "ad_set")).toMatchObject({ rows: 0 });
    // The campaigns the ad set import created are still used by the campaign-level rows, so they stay.
    expect(await counts(tenant.businessId)).toEqual({ channels: 1, campaigns: 4, adSets: 0, ads: 0 });
    expect((await totals(tenant.businessId, "meta", "campaign")).rows).toBe(metaCampaignRows.length);
  });
});

describe("Meta ad report, against the database", () => {
  let tenant: Tenant;

  beforeAll(async () => {
    tenant = await createTenant("meta-ads");
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("builds the whole campaign, ad set and ad chain and rolls it back to nothing", async () => {
    const header = ["Day", "Campaign name", "Ad set name", "Ad name", "Amount spent (INR)", "Impressions", "Link clicks", "Purchases", "Purchases conversion value"];
    const rows = [
      ["2026-10-01", "Spring", "Broad", "Video 1", "100.00", "1000", "20", "1", "600.00"],
      ["2026-10-01", "Spring", "Broad", "Video 2", "50.00", "500", "5", "0", "0.00"],
      ["2026-10-02", "Spring", "Broad", "Video 1", "80.00", "900", "18", "2", "1100.00"],
    ];
    const result = await importFile(tenant, { source: "meta_ads", reportType: "ad_performance", fileName: "SAMPLE-meta-ads.csv", content: toCsv(header, rows) });
    expect(result.summary.imported).toMatchObject({ created: 3 });
    expect(await counts(tenant.businessId)).toEqual({ channels: 1, campaigns: 1, adSets: 1, ads: 2 });
    expect(await totals(tenant.businessId, "meta", "ad")).toMatchObject({ rows: 3, spend: 230, clicks: 43, conversions: 3, value: 1700 });
    await rollback(tenant, result.importId);
    expect(await counts(tenant.businessId)).toEqual({ channels: 0, campaigns: 0, adSets: 0, ads: 0 });
    expect((await totals(tenant.businessId)).rows).toBe(0);
  });
});

describe("Google campaign report, against the database", () => {
  let tenant: Tenant;
  let result: PipelineResult;

  beforeAll(async () => {
    tenant = await createTenant("google-campaigns");
    result = await importFile(tenant, { source: "google_ads", reportType: "campaign_performance", fileName: "SAMPLE-google-campaigns.csv", content: googleCsv(google) });
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("reads past the title lines, leaves out the totals row, and loads every campaign-day", async () => {
    expect(result.summary.summaryRows).toBe(1);
    expect(result.summary.validRows).toBe(google.length);
    expect(result.summary.invalidRows).toBe(0);
    expect(result.summary.imported).toMatchObject({ created: google.length });
    expect(await counts(tenant.businessId)).toEqual({ channels: 1, campaigns: 3, adSets: 0, ads: 0 });
  });

  it("keeps fractional conversions exactly, and the totals match", async () => {
    const truth = adsTruth(google, FIRST, LAST);
    const t = await totals(tenant.businessId, "google", "campaign");
    expect(t.rows).toBe(google.length);
    expect(t.spend).toBeCloseTo(truth.spend, 2);
    expect(t.impressions).toBe(truth.impressions);
    expect(t.clicks).toBe(truth.clicks);
    expect(t.conversions).toBeCloseTo(truth.conversions, 2);
    expect(t.value).toBeCloseTo(truth.conversionValue, 2);
    expect(Number.isInteger(t.conversions)).toBe(false);
  });

  it("files it under its own channel, never mixed with Meta's", async () => {
    const channel = await db.marketingChannel.findFirstOrThrow({ where: { businessId: tenant.businessId } });
    expect(channel.name).toBe("google");
  });

  it("rolls back to nothing", async () => {
    await rollback(tenant, result.importId);
    expect(await counts(tenant.businessId)).toEqual({ channels: 0, campaigns: 0, adSets: 0, ads: 0 });
  });
});

describe("files that can't be added to the daily figures", () => {
  let tenant: Tenant;

  beforeAll(async () => {
    tenant = await createTenant("ads-rejects");
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("rejects a Meta export that covers a range in each row, and loads nothing", async () => {
    const header = ["Campaign name", "Reporting starts", "Reporting ends", "Amount spent (INR)", "Impressions"];
    const rows = [
      ["Spring", "2026-10-01", "2026-10-31", "4500.00", "90000"],
      ["Autumn", "2026-10-01", "2026-10-31", "2500.00", "50000"],
    ];
    const result = await importFile(tenant, { source: "meta_ads", reportType: "campaign_performance", fileName: "SAMPLE-meta-range.csv", content: toCsv(header, rows), validateOnly: true });
    expect(result.summary.validRows).toBe(0);
    expect(result.summary.invalidRows).toBe(2);
    expect(result.summary.issues.map((issue) => issue.code)).toContain("range_row");
    expect(result.summary.issues.find((issue) => issue.code === "range_row")?.examples[0].message).toMatch(/breakdown "Day"/);
    expect((await totals(tenant.businessId)).rows).toBe(0);
  });

  it("reads a Meta export of a single day (start = end) as that day", async () => {
    const header = ["Campaign name", "Reporting starts", "Reporting ends", "Amount spent (INR)", "Impressions"];
    const result = await importFile(tenant, { source: "meta_ads", reportType: "campaign_performance", fileName: "SAMPLE-meta-one-day.csv", content: toCsv(header, [["Spring", "2026-10-05", "2026-10-05", "300.00", "6000"]]) });
    expect(result.summary.imported).toMatchObject({ created: 1 });
    const metric = await db.adMetric.findFirstOrThrow({ where: { campaign: { channel: { businessId: tenant.businessId } } } });
    expect(metric.date.toISOString().slice(0, 10)).toBe("2026-10-05");
    expect(metric.conversions).toBeNull(); // the file said nothing about conversions, which is not the same as none
    expect(metric.conversionValue).toBeNull();
    await rollback(tenant, result.importId);
  });

  it("rejects rows in another currency", async () => {
    const header = ["Day", "Campaign", "Currency code", "Cost", "Impressions", "Clicks"];
    const result = await importFile(tenant, { source: "google_ads", reportType: "campaign_performance", fileName: "SAMPLE-google-usd.csv", content: toCsv(header, [["2026-10-01", "Search", "USD", "50.00", "1000", "20"]]), validateOnly: true });
    expect(result.summary.invalidRows).toBe(1);
    expect(result.summary.issues.map((issue) => issue.code)).toContain("currency");
  });
});

describe("a day that is spread over several rows", () => {
  let tenant: Tenant;

  beforeAll(async () => {
    tenant = await createTenant("ads-breakdown");
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("adds them up, even when they are more than a loading chunk apart in the file", async () => {
    // Placement breakdown: the same campaign and day has a row per placement. Rows for the same day are 1,100 rows apart,
    // so they are loaded in different chunks, and the second must be added to the first, not replace or skip it.
    const header = ["Day", "Campaign name", "Placement", "Amount spent (INR)", "Impressions", "Link clicks"];
    const days = Array.from({ length: 30 }, (_, i) => `2026-09-${String(i + 1).padStart(2, "0")}`);
    const campaigns = Array.from({ length: 40 }, (_, i) => `Campaign ${i + 1}`);
    const rows: string[][] = [];
    for (const campaign of campaigns) for (const day of days) rows.push([day, campaign, "Feed", "10.00", "100", "2"]); // 1,200 rows
    for (const campaign of campaigns) for (const day of days) rows.push([day, campaign, "Reels", "5.50", "50", "1"]); // 1,200 more, same days
    const result = await importFile(tenant, { source: "meta_ads", reportType: "campaign_performance", fileName: "SAMPLE-meta-placements.csv", content: toCsv(header, rows) });

    expect(result.summary.duplicateRows).toBe(0);
    expect(result.summary.validRows).toBe(2400);
    const t = await totals(tenant.businessId, "meta", "campaign");
    expect(t.rows).toBe(1200); // a row per campaign and day, not per placement
    expect(t.spend).toBeCloseTo(1200 * 15.5, 2);
    expect(t.impressions).toBe(1200 * 150);
    expect(t.clicks).toBe(1200 * 3);
    // Created counts the rows made; the ones added to a row of the same import aren't counted as new.
    expect(result.summary.imported?.created).toBe(1200);

    await rollback(tenant, result.importId);
    expect((await totals(tenant.businessId)).rows).toBe(0);
  });
});

describe("the same campaigns named by id in one export and by name in another", () => {
  const FILE = { source: "meta_ads", reportType: "campaign_performance" } as const;
  const truth = adsTruth(metaCampaignRows, FIRST, LAST);

  it("are one campaign each, so their spend is not counted twice", async () => {
    const tenant = await createTenant("meta-identity");
    try {
      const withIds = metaCsv(metaCampaignRows, "campaign");
      await importFile(tenant, { ...FILE, fileName: "SAMPLE-names-only.csv", content: dropColumn(withIds, "Campaign ID") });
      expect((await counts(tenant.businessId)).campaigns).toBe(4);

      // The same days again, from an export that has the Campaign ID column (as a later export with the column added would).
      await importFile(tenant, { ...FILE, fileName: "SAMPLE-with-ids.csv", content: withIds });
      expect((await counts(tenant.businessId)).campaigns).toBe(4); //  not 8
      const t = await totals(tenant.businessId, "meta", "campaign");
      expect(t.rows).toBe(metaCampaignRows.length); //                 a row per campaign and day, not two
      expect(t.spend).toBeCloseTo(truth.spend, 2); //                  the second file replaced the first's figures, not added to them

      await importFile(tenant, { ...FILE, fileName: "SAMPLE-names-only-again.csv", content: dropColumn(withIds, "Campaign ID") });
      expect((await counts(tenant.businessId)).campaigns).toBe(4);
      expect((await totals(tenant.businessId, "meta", "campaign")).spend).toBeCloseTo(truth.spend, 2);
    } finally {
      await tenant.dispose();
    }
  });

  it("are kept apart when two campaigns have different ids but one name", async () => {
    const tenant = await createTenant("meta-same-name");
    try {
      const rows = metaCampaignRows.filter((row) => row.campaign === metaCampaignRows[0].campaign);
      const twin = rows.map((row) => ({ ...row, campaignId: `${row.campaignId}9` }));
      await importFile(tenant, { ...FILE, fileName: "SAMPLE-one.csv", content: metaCsv(rows, "campaign") });
      await importFile(tenant, { ...FILE, fileName: "SAMPLE-two.csv", content: metaCsv(twin, "campaign") });
      expect((await counts(tenant.businessId)).campaigns).toBe(2);
    } finally {
      await tenant.dispose();
    }
  });
});

describe("running an ad import again after a restart", () => {
  it("takes back what the first attempt committed instead of adding to it", async () => {
    const tenant = await createTenant("meta-restart");
    try {
      const run = await importFile(tenant, { source: "meta_ads", reportType: "campaign_performance", fileName: "SAMPLE-meta-restart.csv", content: metaCsv(metaCampaignRows, "campaign") });
      const before = await totals(tenant.businessId, "meta", "campaign");
      await runImport(run.importId); // what the worker does after a crash: the same import again, its first attempt's rows already in
      expect(await totals(tenant.businessId, "meta", "campaign")).toEqual(before);
      expect((await counts(tenant.businessId)).campaigns).toBe(4);
    } finally {
      await tenant.dispose();
    }
  });
});

describe("rolling ad imports back in the wrong order", () => {
  it("refuses while a later import has changed the same days", async () => {
    const tenant = await createTenant("meta-rollback-order");
    try {
      const FILE = { source: "meta_ads", reportType: "campaign_performance" } as const;
      const a = await importFile(tenant, { ...FILE, fileName: "SAMPLE-a.csv", content: metaCsv(metaCampaignRows, "campaign") });
      const b = await importFile(tenant, { ...FILE, fileName: "SAMPLE-b.csv", content: metaCsv(metaCampaignRows, "campaign") });
      await expect(rollback(tenant, a.importId)).rejects.toMatchObject({ status: 409 });
      await rollback(tenant, b.importId);
      await rollback(tenant, a.importId);
      expect((await totals(tenant.businessId)).rows).toBe(0);
    } finally {
      await tenant.dispose();
    }
  });
});

describe("a campaign that is renamed in the platform", () => {
  const FILE = { source: "meta_ads", reportType: "campaign_performance" } as const;
  const HEADER = ["Day", "Campaign name", "Campaign ID", "Amount spent (INR)", "Impressions"];
  const csv = (rows: [string, string, string, string, string][]) => toCsv(HEADER, rows);
  const days = async (businessId: string) =>
    (await db.adMetric.findMany({ where: { campaign: { channel: { businessId } } }, orderBy: { date: "asc" } })).map((row) => [row.date.toISOString().slice(0, 10), Number(row.spend)]);
  const campaignsOf = async (businessId: string) => (await db.campaign.findMany({ where: { channel: { businessId } }, select: { externalCampaignId: true, name: true } })).sort((a, b) => a.name.localeCompare(b.name));

  it("stays one campaign when both exports carry its id: the new name wins, overlapping days are replaced not added, and undo puts the old name back", async () => {
    const tenant = await createTenant("meta-rename");
    try {
      const before = await importFile(tenant, { ...FILE, fileName: "before-rename.csv", content: csv([["2026-10-01", "Spring", "555", "100.00", "1000"], ["2026-10-02", "Spring", "555", "200.00", "2000"], ["2026-10-03", "Spring", "555", "300.00", "3000"]]) });
      const after = await importFile(tenant, { ...FILE, fileName: "after-rename.csv", content: csv([["2026-10-03", "Summer", "555", "310.00", "3100"], ["2026-10-04", "Summer", "555", "400.00", "4000"]]) });

      expect(await campaignsOf(tenant.businessId)).toEqual([{ externalCampaignId: "555", name: "Summer" }]);
      expect(await days(tenant.businessId)).toEqual([["2026-10-01", 100], ["2026-10-02", 200], ["2026-10-03", 310], ["2026-10-04", 400]]);
      expect((await totals(tenant.businessId)).spend).toBeCloseTo(1010, 2); // never 1,320: the 3rd is not counted under both names

      await rollback(tenant, after.importId);
      expect(await campaignsOf(tenant.businessId)).toEqual([{ externalCampaignId: "555", name: "Spring" }]);
      expect(await days(tenant.businessId)).toEqual([["2026-10-01", 100], ["2026-10-02", 200], ["2026-10-03", 300]]);

      await rollback(tenant, before.importId);
      expect(await counts(tenant.businessId)).toEqual({ channels: 0, campaigns: 0, adSets: 0, ads: 0 });
    } finally {
      await tenant.dispose();
    }
  });

  it("takes the id onto a campaign first stored by its name, so a later rename still finds it; undo puts the name back as the key", async () => {
    const tenant = await createTenant("meta-backfill");
    try {
      const named = toCsv(["Day", "Campaign name", "Amount spent (INR)", "Impressions"], [["2026-10-01", "Spring", "100.00", "1000"], ["2026-10-02", "Spring", "200.00", "2000"]]);
      await importFile(tenant, { ...FILE, fileName: "names-only.csv", content: named });
      expect(await campaignsOf(tenant.businessId)).toEqual([{ externalCampaignId: "Spring", name: "Spring" }]);

      const withId = await importFile(tenant, { ...FILE, fileName: "with-id.csv", content: csv([["2026-10-02", "Spring", "555", "200.00", "2000"], ["2026-10-03", "Spring", "555", "300.00", "3000"]]) });
      expect(await campaignsOf(tenant.businessId)).toEqual([{ externalCampaignId: "555", name: "Spring" }]);

      await importFile(tenant, { ...FILE, fileName: "renamed.csv", content: csv([["2026-10-03", "Summer", "555", "300.00", "3000"], ["2026-10-04", "Summer", "555", "400.00", "4000"]]) });
      expect(await campaignsOf(tenant.businessId)).toEqual([{ externalCampaignId: "555", name: "Summer" }]); // one campaign, not two
      expect((await totals(tenant.businessId)).spend).toBeCloseTo(1000, 2);

      await rollback(tenant, (await db.import.findFirstOrThrow({ where: { businessId: tenant.businessId, fileName: "renamed.csv" } })).id);
      await rollback(tenant, withId.importId);
      expect(await campaignsOf(tenant.businessId)).toEqual([{ externalCampaignId: "Spring", name: "Spring" }]);
    } finally {
      await tenant.dispose();
    }
  });
});

describe("ad files that could be mixed into rupees or merge two campaigns", () => {
  const FILE = { source: "meta_ads", reportType: "campaign_performance" } as const;
  let tenant: Tenant;

  beforeAll(async () => {
    tenant = await createTenant("ads-unsafe");
  });
  afterAll(async () => {
    await tenant?.dispose();
  });

  it("rejects a file whose spend column is headed with another currency, even with no Currency column", async () => {
    const result = await importFile(tenant, { ...FILE, fileName: "usd-header.csv", content: toCsv(["Day", "Campaign name", "Amount spent (USD)", "Impressions"], [["2026-10-01", "Spring", "50.00", "1000"]]), validateOnly: true });
    expect(result.summary.validRows).toBe(0);
    expect(result.summary.issues.find((issue) => issue.code === "currency")?.examples[0].message).toMatch(/in USD/);
    expect((await totals(tenant.businessId)).rows).toBe(0);
  });

  it("rejects spend written with another currency's marker", async () => {
    const result = await importFile(tenant, { ...FILE, fileName: "usd-value.csv", content: toCsv(["Day", "Campaign name", "Amount spent", "Impressions"], [["2026-10-01", "Spring", "USD 50.00", "1000"], ["2026-10-02", "Spring", "$60", "1000"], ["2026-10-03", "Spring", "70.00", "1000"]]), validateOnly: true });
    expect(result.summary.validRows).toBe(1);
    expect(result.summary.invalidRows).toBe(2);
  });

  it("rejects campaign ids that Excel has shortened, instead of merging different campaigns into one", async () => {
    const result = await importFile(tenant, {
      ...FILE,
      fileName: "shortened.csv",
      content: toCsv(["Day", "Campaign name", "Campaign ID", "Amount spent (INR)", "Impressions"], [["2026-10-01", "One", "1.20211E+14", "10.00", "100"], ["2026-10-01", "Two", "1.20211E+14", "20.00", "200"]]),
      validateOnly: true,
    });
    expect(result.summary.validRows).toBe(0);
    expect(result.summary.issues.map((issue) => issue.code)).toContain("id_shortened");
  });
});
