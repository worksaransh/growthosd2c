// Sample ad platform reports for the same made-up shop as shopify.ts: Meta Ads Manager (campaign and ad set depth, a
// Day breakdown) and a Google Ads campaign report (title lines above the header, a totals row below), over the same
// days as the orders. Everything is invented; the files are named SAMPLE-... so the app can tell them from real ones.
// The totals are worked out here from the generated rows, independently of the importer, so it can be checked against them.
import { toCsv } from "./csv";
import { makeRng } from "./rng";
import { addDays, fixed2, money, weekday } from "./time";
import { DEFAULT_SAMPLE, type SampleConfig } from "./shopify";

export type AdChannelName = "meta" | "google";

/** One campaign (or ad set) on one day, as a platform reports it. */
export type AdRow = {
  channel: AdChannelName;
  campaignId: string;
  campaign: string;
  adSetId: string | null;
  adSet: string | null;
  date: string;
  spend: number;
  impressions: number;
  reach: number;
  clicks: number;
  /** As the platform counts them: whole purchases at Meta, fractional conversions at Google. */
  conversions: number;
  conversionValue: number;
};

type CampaignPlan = {
  id: string;
  name: string;
  /** Typical daily spend in rupees. */
  daily: number;
  /** Cost per thousand impressions (Meta), or cost per click (Google). */
  cost: number;
  ctr: number;
  cvr: number;
  aov: number;
  /** First day it runs, when it doesn't run the whole time. */
  from?: string;
  adSets?: { id: string; name: string; share: number }[];
};

const META_PLANS: CampaignPlan[] = [
  {
    id: "120211000000101", name: "Company | Prospecting | Gel Pens", daily: 520, cost: 135, ctr: 0.017, cvr: 0.028, aov: 520,
    adSets: [{ id: "120211000100101", name: "Broad 18-45", share: 0.6 }, { id: "120211000100102", name: "Interest: Stationery", share: 0.4 }],
  },
  {
    id: "120211000000102", name: "Company | Prospecting | Notebooks", daily: 380, cost: 128, ctr: 0.0155, cvr: 0.026, aov: 560,
    adSets: [{ id: "120211000100201", name: "Broad 18-45", share: 0.55 }, { id: "120211000100202", name: "Lookalike 1% Buyers", share: 0.45 }],
  },
  {
    id: "120211000000103", name: "Company | Retargeting | Site Visitors", daily: 180, cost: 210, ctr: 0.022, cvr: 0.06, aov: 610,
    adSets: [{ id: "120211000100301", name: "Visited 30 days", share: 0.7 }, { id: "120211000100302", name: "Added to cart 14 days", share: 0.3 }],
  },
  {
    id: "120211000000104", name: "Company | Festive Sale", daily: 600, cost: 150, ctr: 0.019, cvr: 0.03, aov: 640, from: "2026-10-10",
    adSets: [{ id: "120211000100401", name: "Broad 18-55", share: 0.65 }, { id: "120211000100402", name: "Interest: Gifting", share: 0.35 }],
  },
];

const GOOGLE_PLANS: CampaignPlan[] = [
  { id: "20987650001", name: "Search | Brand", daily: 90, cost: 9, ctr: 0.12, cvr: 0.09, aov: 480 },
  { id: "20987650002", name: "Search | Generic Stationery", daily: 260, cost: 21, ctr: 0.045, cvr: 0.035, aov: 450 },
  { id: "20987650003", name: "Shopping | All Products", daily: 340, cost: 12, ctr: 0.013, cvr: 0.03, aov: 500 },
];

/** More on weekends and Mondays, less midweek, the way a shop's traffic tends to run. */
const WEEKDAY_FACTOR = [1.1, 1.05, 0.95, 0.92, 0.95, 1.0, 1.12];

export function generateAds(config: SampleConfig = DEFAULT_SAMPLE): { meta: AdRow[]; google: AdRow[] } {
  // A seed of its own, so the ads don't change when the orders' sample does.
  const rng = makeRng(config.seed + 7);
  const start = addDays(config.endDate, -(config.days - 1));
  const meta: AdRow[] = [];
  const google: AdRow[] = [];

  for (let offset = 0; offset < config.days; offset += 1) {
    const date = addDays(start, offset);
    const weekdayFactor = WEEKDAY_FACTOR[weekday(date)];

    for (const plan of META_PLANS) {
      if (plan.from && date < plan.from) continue;
      for (const adSet of plan.adSets!) {
        const spend = money(plan.daily * adSet.share * weekdayFactor * (0.85 + 0.3 * rng.next()));
        const impressions = Math.round((spend / plan.cost) * 1000);
        const clicks = Math.round(impressions * plan.ctr * (0.9 + 0.2 * rng.next()));
        const conversions = Math.round(clicks * plan.cvr * (0.8 + 0.4 * rng.next()));
        meta.push({
          channel: "meta", campaignId: plan.id, campaign: plan.name, adSetId: adSet.id, adSet: adSet.name, date,
          spend, impressions, reach: Math.round(impressions * (0.62 + 0.1 * rng.next())), clicks, conversions,
          conversionValue: money(conversions * plan.aov * (0.9 + 0.2 * rng.next())),
        });
      }
    }

    for (const plan of GOOGLE_PLANS) {
      const spend = money(plan.daily * weekdayFactor * (0.85 + 0.3 * rng.next()));
      const clicks = Math.max(1, Math.round(spend / plan.cost));
      const impressions = Math.round(clicks / (plan.ctr * (0.9 + 0.2 * rng.next())));
      const conversions = money(clicks * plan.cvr * (0.8 + 0.4 * rng.next())); // fractional, as with data-driven attribution
      google.push({
        channel: "google", campaignId: plan.id, campaign: plan.name, adSetId: null, adSet: null, date,
        spend, impressions, reach: 0, clicks, conversions, conversionValue: money(conversions * plan.aov * (0.9 + 0.2 * rng.next())),
      });
    }
  }
  return { meta, google };
}

/** Ad set rows added up to campaign rows: the same figures a campaign-level report shows. */
export function rollUpToCampaigns(rows: readonly AdRow[]): AdRow[] {
  const byKey = new Map<string, AdRow>();
  for (const row of rows) {
    const key = `${row.campaignId}|${row.date}`;
    const known = byKey.get(key);
    if (!known) {
      byKey.set(key, { ...row, adSetId: null, adSet: null });
      continue;
    }
    known.spend = money(known.spend + row.spend);
    known.impressions += row.impressions;
    known.reach += row.reach;
    known.clicks += row.clicks;
    known.conversions += row.conversions;
    known.conversionValue = money(known.conversionValue + row.conversionValue);
  }
  return [...byKey.values()];
}

// ── The files ──────────────────────────────────────────────────────────────────────────────────

const ratio = (part: number, whole: number) => (whole === 0 ? 0 : part / whole);

// The ID columns are optional in Ads Manager (you add them under Columns); the sample has them, so the importer's
// by-ID path is the one exercised here, and the by-name path is covered by tests that leave them out.
const META_TAIL = ["Delivery", "Reporting starts", "Reporting ends", "Amount spent (INR)", "Impressions", "Reach", "Link clicks", "CTR (link click-through rate)", "CPC (cost per link click)", "CPM (cost per 1,000 impressions)", "Purchases", "Purchases conversion value", "Purchase ROAS (return on ad spend)"];
const META_HEADERS = {
  campaign: ["Day", "Campaign name", "Campaign ID", ...META_TAIL],
  ad_set: ["Day", "Campaign name", "Campaign ID", "Ad set name", "Ad set ID", ...META_TAIL],
} as const;

/**
 * Meta's Ads Manager export with the Day breakdown: Reporting starts and ends are the whole export's range on every row
 * (not the row's day), which the importer has to know to ignore.
 */
export function metaCsv(rows: readonly AdRow[], level: "campaign" | "ad_set"): string {
  const first = rows.reduce((min, row) => (row.date < min ? row.date : min), rows[0].date);
  const last = rows.reduce((max, row) => (row.date > max ? row.date : max), rows[0].date);
  const body = rows.map((row) => {
    const common = [
      row.date,
      row.campaign,
      row.campaignId,
      ...(level === "ad_set" ? [row.adSet ?? "", row.adSetId ?? ""] : []),
      "active",
      first,
      last,
      fixed2(row.spend),
      row.impressions,
      row.reach,
      row.clicks,
      ratio(row.clicks, row.impressions) * 100 === 0 ? "0" : (ratio(row.clicks, row.impressions) * 100).toFixed(2),
      row.clicks === 0 ? "" : fixed2(row.spend / row.clicks),
      row.impressions === 0 ? "" : fixed2((row.spend / row.impressions) * 1000),
      row.conversions,
      fixed2(row.conversionValue),
      row.spend === 0 ? "" : (row.conversionValue / row.spend).toFixed(2),
    ];
    return common;
  });
  return toCsv(META_HEADERS[level], body);
}

const GOOGLE_HEADERS = ["Day", "Campaign", "Campaign ID", "Campaign status", "Currency code", "Cost", "Impressions", "Clicks", "CTR", "Avg. CPC", "Conversions", "Conv. value", "Cost / conv.", "Conv. value / cost"];

/** Google Ads' campaign report: two title lines, the header, a row per campaign and day, and a totals row. */
export function googleCsv(rows: readonly AdRow[]): string {
  const first = rows.reduce((min, row) => (row.date < min ? row.date : min), rows[0].date);
  const last = rows.reduce((max, row) => (row.date > max ? row.date : max), rows[0].date);
  const body = rows.map((row) => [
    row.date, row.campaign, row.campaignId, "Enabled", "INR", fixed2(row.spend), row.impressions, row.clicks,
    `${(ratio(row.clicks, row.impressions) * 100).toFixed(2)}%`, row.clicks === 0 ? "" : fixed2(row.spend / row.clicks),
    row.conversions.toFixed(2), fixed2(row.conversionValue), row.conversions === 0 ? "" : fixed2(row.spend / row.conversions), (row.conversionValue / row.spend).toFixed(2),
  ]);
  const sum = (pick: (row: AdRow) => number) => rows.reduce((total, row) => total + pick(row), 0);
  const total = [
    "Total: Account", "--", "--", "--", "INR", fixed2(sum((row) => row.spend)), sum((row) => row.impressions), sum((row) => row.clicks),
    `${(ratio(sum((row) => row.clicks), sum((row) => row.impressions)) * 100).toFixed(2)}%`, "", sum((row) => row.conversions).toFixed(2), fixed2(sum((row) => row.conversionValue)), "", "",
  ];
  const lines = toCsv(GOOGLE_HEADERS, [...body, total]).split("\r\n");
  const monthName = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  return [`Campaign report`, `${monthName(first)} - ${monthName(last)}`, ...lines].join("\r\n");
}

// ── The figures the importer and dashboards must reproduce ─────────────────────────────────────

export type AdTruth = {
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  conversionValue: number;
  /** Days that have any spend in the period. */
  days: number;
  byCampaign: Record<string, { spend: number; impressions: number; clicks: number; conversions: number; conversionValue: number }>;
};

export function adsTruth(rows: readonly AdRow[], from: string, to: string): AdTruth {
  const truth: AdTruth = { spend: 0, impressions: 0, clicks: 0, conversions: 0, conversionValue: 0, days: 0, byCampaign: {} };
  const days = new Set<string>();
  for (const row of rows) {
    if (row.date < from || row.date > to) continue;
    days.add(row.date);
    truth.spend += row.spend;
    truth.impressions += row.impressions;
    truth.clicks += row.clicks;
    truth.conversions += row.conversions;
    truth.conversionValue += row.conversionValue;
    const campaign = (truth.byCampaign[row.campaignId] ??= { spend: 0, impressions: 0, clicks: 0, conversions: 0, conversionValue: 0 });
    campaign.spend += row.spend;
    campaign.impressions += row.impressions;
    campaign.clicks += row.clicks;
    campaign.conversions += row.conversions;
    campaign.conversionValue += row.conversionValue;
  }
  truth.days = days.size;
  truth.spend = money(truth.spend);
  truth.conversions = money(truth.conversions);
  truth.conversionValue = money(truth.conversionValue);
  for (const campaign of Object.values(truth.byCampaign)) {
    campaign.spend = money(campaign.spend);
    campaign.conversions = money(campaign.conversions);
    campaign.conversionValue = money(campaign.conversionValue);
  }
  return truth;
}
