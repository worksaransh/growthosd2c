import { parse } from "csv-parse/sync";
import { describe, expect, it } from "vitest";
import { adsTruth, generateAds, googleCsv, metaCsv, rollUpToCampaigns } from "./ads";
import { DEFAULT_SAMPLE } from "./shopify";

describe("sample ad reports", () => {
  const { meta, google } = generateAds();

  it("are the same every time", () => {
    const again = generateAds();
    expect(metaCsv(again.meta, "ad_set")).toBe(metaCsv(meta, "ad_set"));
    expect(googleCsv(again.google)).toBe(googleCsv(google));
  });

  it("cover the same ninety days as the sample orders, with the festive campaign starting late", () => {
    const days = new Set(meta.map((row) => row.date));
    expect(days.size).toBe(DEFAULT_SAMPLE.days);
    expect([...days].sort()[0]).toBe("2026-08-03");
    expect([...days].sort().at(-1)).toBe("2026-10-31");
    const festive = meta.filter((row) => row.campaign === "Company | Festive Sale");
    expect(festive.map((row) => row.date).sort()[0]).toBe("2026-10-10");
  });

  it("have believable numbers: the platform claims something, and clicks never exceed impressions", () => {
    for (const row of [...meta, ...google]) {
      expect(row.spend).toBeGreaterThan(0);
      expect(row.clicks).toBeLessThanOrEqual(row.impressions);
      expect(row.conversions).toBeGreaterThanOrEqual(0);
    }
    const truth = adsTruth([...meta, ...google], "2026-08-03", "2026-10-31");
    expect(truth.conversionValue / truth.spend).toBeGreaterThan(1);
    expect(truth.conversionValue / truth.spend).toBeLessThan(15);
  });

  it("report whole purchases at Meta and fractional conversions at Google", () => {
    expect(meta.every((row) => Number.isInteger(row.conversions))).toBe(true);
    expect(google.some((row) => !Number.isInteger(row.conversions))).toBe(true);
  });

  it("add up from ad sets to campaigns", () => {
    const campaigns = rollUpToCampaigns(meta);
    const sum = (rows: typeof meta, pick: (row: (typeof meta)[number]) => number) => rows.reduce((total, row) => total + pick(row), 0);
    expect(Math.abs(sum(campaigns, (row) => row.spend) - sum(meta, (row) => row.spend))).toBeLessThan(0.01);
    expect(sum(campaigns, (row) => row.clicks)).toBe(sum(meta, (row) => row.clicks));
    expect(campaigns.length).toBeLessThan(meta.length);
  });

  it("work out the truth for a period, overall and by campaign", () => {
    const october = adsTruth(meta, "2026-10-01", "2026-10-31");
    expect(october.days).toBe(31);
    expect(Object.keys(october.byCampaign)).toHaveLength(4);
    const byCampaignSpend = Object.values(october.byCampaign).reduce((total, campaign) => total + campaign.spend, 0);
    expect(Math.abs(byCampaignSpend - october.spend)).toBeLessThan(0.02);
    expect(adsTruth(meta, "2025-01-01", "2025-01-31")).toMatchObject({ spend: 0, days: 0, byCampaign: {} });
  });
});

describe("the sample files", () => {
  const { meta, google } = generateAds({ ...DEFAULT_SAMPLE, days: 7 });

  it("write Meta's campaign report with a Day column and whole-export reporting dates", () => {
    const rows: string[][] = parse(metaCsv(rollUpToCampaigns(meta), "campaign"));
    const header = rows[0];
    expect(header).toContain("Day");
    expect(header).toContain("Amount spent (INR)");
    expect(header).not.toContain("Ad set name");
    const col = (name: string) => header.indexOf(name);
    expect(new Set(rows.slice(1).map((row) => row[col("Reporting starts")]))).toEqual(new Set(["2026-10-25"]));
    expect(new Set(rows.slice(1).map((row) => row[col("Reporting ends")]))).toEqual(new Set(["2026-10-31"]));
    expect(new Set(rows.slice(1).map((row) => row[col("Day")])).size).toBe(7);
  });

  it("write Meta's ad set report one row per ad set and day", () => {
    const rows: string[][] = parse(metaCsv(meta, "ad_set"));
    expect(rows[0]).toContain("Ad set name");
    expect(rows.length - 1).toBe(meta.length);
  });

  it("write Google's report with title lines above the header and a totals row that adds up", () => {
    const text = googleCsv(google);
    const lines = text.split("\r\n");
    expect(lines[0]).toBe("Campaign report");
    expect(lines[1]).toBe("October 25, 2026 - October 31, 2026");
    const rows: string[][] = parse(lines.slice(2).join("\r\n"), { relax_column_count: true, skip_empty_lines: true });
    expect(rows[0][0]).toBe("Day");
    const last = rows.at(-1)!;
    expect(last[0]).toBe("Total: Account");
    const cost = rows[0].indexOf("Cost");
    const sum = rows.slice(1, -1).reduce((total, row) => total + Number(row[cost]), 0);
    expect(Math.abs(sum - Number(last[cost]))).toBeLessThan(0.01);
    expect(rows.length - 2).toBe(google.length);
  });
});
