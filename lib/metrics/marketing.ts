// Ad figures, straight from the ad_metrics rows. Every figure follows docs/metric-definitions.md.
//
// One rule decides what is added up: a campaign may have been imported at more than one depth (a campaign report and an
// ad set report both give its spend), and adding both would count it twice. For each campaign and day the SHALLOWEST
// depth that has a row is used, and the deeper rows are left out. A day that only an ad set report covers is still
// counted, from the ad sets.
//
// What the platform says it got (purchases, their value) is summed only from rows that said something: a null is "the
// file didn't report it", which is different from none, so a ROAS is only worked out over the spend that came with a
// claim. Dates are calendar days as the platform reports them: there is no timezone to convert.
import { Prisma, type DataSourceType } from "@/generated/prisma/client";
import type { DateRange } from "@/lib/date-range";
import { db } from "@/lib/db";
import { gapsWithin, intersectCoverage, rangeCoverage, type ImportCoverage, type PeriodCoverage } from "./coverage";
import { importedSpans } from "./import-spans";
import { eachDay } from "./period";

export type AdChannelKey = "meta" | "google";
export const AD_CHANNELS: readonly AdChannelKey[] = ["meta", "google"];
export const CHANNEL_LABEL: Record<AdChannelKey, string> = { meta: "Meta Ads", google: "Google Ads" };

export type AdCoverage = ImportCoverage;

const SOURCE_OF: Record<AdChannelKey, DataSourceType> = { meta: "meta_ads", google: "google_ads" };

async function channelCoverage(businessId: string, channel: AdChannelKey): Promise<AdCoverage> {
  const [row] = await db.$queryRaw<{ from: string | null; to: string | null }[]>(Prisma.sql`
    SELECT to_char(MIN(am.date), 'YYYY-MM-DD') AS "from", to_char(MAX(am.date), 'YYYY-MM-DD') AS "to"
    FROM ad_metrics am
    JOIN campaigns c ON c.id = am.campaign_id
    JOIN marketing_channels ch ON ch.id = c.channel_id
    WHERE ch.business_id = ${businessId} AND ch.name = ${channel}`);
  if (!row?.from || !row.to) return null;
  return { from: row.from, to: row.to, gaps: gapsWithin(await importedSpans(businessId, [SOURCE_OF[channel]]), row.from, row.to) };
}

/**
 * The days ad figures were imported for, and the days between with nothing imported. For several channels it is the days
 * EVERY channel that has any figures covers: a month with Meta but no Google spend is not a whole month of ad spend.
 * A channel nothing was ever imported for is left out (there is no way to know it was used).
 */
export async function adCoverage(businessId: string, channels: readonly AdChannelKey[] = AD_CHANNELS): Promise<AdCoverage> {
  return intersectCoverage(await Promise.all(channels.map((channel) => channelCoverage(businessId, channel))));
}

/** Each channel's own coverage, for the lines that show Meta and Google spend apart. */
export async function adChannelCoverage(businessId: string): Promise<Record<AdChannelKey, AdCoverage>> {
  const [meta, google] = await Promise.all([channelCoverage(businessId, "meta"), channelCoverage(businessId, "google")]);
  return { meta, google };
}

// The rows of the period at the depth that is used. The one place that decides what counts; every query starts here.
const ADS = (businessId: string, range: DateRange, channels: readonly AdChannelKey[]) => Prisma.sql`
  r AS (
    SELECT am.date, am.campaign_id, am.spend, am.impressions, am.clicks, am.conversions, am.conversion_value, ch.name AS channel,
           CASE am.level WHEN 'campaign' THEN 1 WHEN 'ad_set' THEN 2 ELSE 3 END AS depth
    FROM ad_metrics am
    JOIN campaigns c ON c.id = am.campaign_id
    JOIN marketing_channels ch ON ch.id = c.channel_id
    WHERE ch.business_id = ${businessId}
      AND ch.name IN (${Prisma.join(channels as AdChannelKey[])})
      AND am.date >= ${range.from}::date AND am.date <= ${range.to}::date
  ),
  a AS (
    SELECT * FROM (SELECT r.*, MIN(depth) OVER (PARTITION BY campaign_id, date) AS best FROM r) shallowest WHERE depth = best
  )`;

const f = (value: unknown): number => (value === null || value === undefined ? 0 : Number(value));
const fOrNull = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));

export type AdsSummary = {
  spend: number;
  impressions: number;
  clicks: number;
  /** What the platform counted as purchases or conversions: null when no row reported any. */
  conversions: number | null;
  conversionValue: number | null;
  /** The spend that came with a reported value (or conversions): the right base for a ROAS (or a cost per conversion). */
  spendWithValue: number;
  spendWithConversions: number;
  days: number;
  campaigns: number;
};

type SummaryRow = Record<keyof AdsSummary, unknown>;

const SUMMARY = Prisma.sql`
  COALESCE(SUM(spend), 0)::float8 AS spend,
  COALESCE(SUM(impressions), 0)::float8 AS impressions,
  COALESCE(SUM(clicks), 0)::float8 AS clicks,
  SUM(conversions)::float8 AS conversions,
  SUM(conversion_value)::float8 AS "conversionValue",
  COALESCE(SUM(spend) FILTER (WHERE conversion_value IS NOT NULL), 0)::float8 AS "spendWithValue",
  COALESCE(SUM(spend) FILTER (WHERE conversions IS NOT NULL), 0)::float8 AS "spendWithConversions"`;

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

function summarize(row: SummaryRow): AdsSummary {
  return {
    spend: round2(f(row.spend)),
    impressions: f(row.impressions),
    clicks: f(row.clicks),
    conversions: fOrNull(row.conversions) === null ? null : round2(f(row.conversions)),
    conversionValue: fOrNull(row.conversionValue) === null ? null : round2(f(row.conversionValue)),
    spendWithValue: round2(f(row.spendWithValue)),
    spendWithConversions: round2(f(row.spendWithConversions)),
    days: f(row.days),
    campaigns: f(row.campaigns),
  };
}

export const EMPTY_ADS: AdsSummary = { spend: 0, impressions: 0, clicks: 0, conversions: null, conversionValue: null, spendWithValue: 0, spendWithConversions: 0, days: 0, campaigns: 0 };

export async function adsSummary(businessId: string, range: DateRange, channels: readonly AdChannelKey[] = AD_CHANNELS): Promise<AdsSummary> {
  const [row] = await db.$queryRaw<SummaryRow[]>(Prisma.sql`
    WITH ${ADS(businessId, range, channels)}
    SELECT ${SUMMARY}, COUNT(DISTINCT date)::int AS days, COUNT(DISTINCT campaign_id)::int AS campaigns FROM a`);
  return summarize(row);
}

export type DailyAds = Omit<AdsSummary, "days" | "campaigns"> & { day: string };

/** One row per calendar day in the range, days with no figures included (as zeros), so a chart has no gaps. */
export async function adsByDay(businessId: string, range: DateRange, channels: readonly AdChannelKey[] = AD_CHANNELS): Promise<DailyAds[]> {
  const rows = await db.$queryRaw<(SummaryRow & { day: string })[]>(Prisma.sql`
    WITH ${ADS(businessId, range, channels)}
    SELECT to_char(date, 'YYYY-MM-DD') AS day, ${SUMMARY} FROM a GROUP BY date ORDER BY date`);
  const byDay = new Map(rows.map((row) => [row.day, summarize(row)]));
  return eachDay(range).map((day) => {
    const { days: _days, campaigns: _campaigns, ...figures } = byDay.get(day) ?? EMPTY_ADS;
    void _days;
    void _campaigns;
    return { day, ...figures };
  });
}

export type CampaignRow = AdsSummary & { id: string; name: string; channel: AdChannelKey };

/** Each campaign's figures for the period, biggest spend first. */
export async function adsByCampaign(businessId: string, range: DateRange, channels: readonly AdChannelKey[] = AD_CHANNELS, limit = 500): Promise<CampaignRow[]> {
  const rows = await db.$queryRaw<(SummaryRow & { id: string; name: string; channel: AdChannelKey })[]>(Prisma.sql`
    WITH ${ADS(businessId, range, channels)}
    SELECT a.campaign_id AS id, c.name, a.channel, ${SUMMARY}, COUNT(DISTINCT a.date)::int AS days, 1 AS campaigns
    FROM a JOIN campaigns c ON c.id = a.campaign_id
    GROUP BY a.campaign_id, c.name, a.channel
    ORDER BY SUM(a.spend) DESC, c.name
    LIMIT ${limit}`);
  return rows.map((row) => ({ ...summarize(row), id: row.id, name: row.name, channel: row.channel }));
}

/** Each channel's figures for the period (channels with nothing in it are present, empty). */
export async function adsByChannel(businessId: string, range: DateRange): Promise<Record<AdChannelKey, AdsSummary>> {
  const entries = await Promise.all(AD_CHANNELS.map(async (channel) => [channel, await adsSummary(businessId, range, [channel])] as const));
  return Object.fromEntries(entries) as Record<AdChannelKey, AdsSummary>;
}

export type ChannelSpend = { spend: number; covered: PeriodCoverage };
export type AdSplit = Record<AdChannelKey, ChannelSpend>;

/** Spend per channel for the period, each with how much of the period that channel's own reports cover (so a channel with nothing imported is Missing, not zero). */
export async function adSplit(businessId: string, range: DateRange, coverage: Record<AdChannelKey, AdCoverage>): Promise<AdSplit> {
  const by = await adsByChannel(businessId, range);
  return {
    meta: { spend: by.meta.spend, covered: rangeCoverage(range, coverage.meta) },
    google: { spend: by.google.spend, covered: rangeCoverage(range, coverage.google) },
  };
}
