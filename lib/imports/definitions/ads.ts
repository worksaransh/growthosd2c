// Ad platform reports: Meta Ads Manager at campaign, ad set and ad depth, and Google Ads campaign reports. Every row is
// one campaign (or ad set, or ad) on one day, so the day breakdown is required: a row that covers a whole date range
// can't be spread across days honestly and is rejected with instructions rather than guessed at.
//
// Rows that share a campaign (or ad set, or ad) and a day are ADDED together, because an export with a further breakdown
// (age, placement, device) has several rows for the same day, and they add up to the day's figure.
//
// What the platform reports as conversions and their value is stored as it says; a file without those columns stores
// "not reported" (null), never zero, so a ROAS is only ever shown when the platform actually claimed something.
import type { Prisma } from "@/generated/prisma/client";
import { Ledger, chunk, clearEffects, effectsOf, snapshot } from "../ledger";
import type { FieldDef, ImportDefinition, LoadProblem, MappedRecord, NormalizeContext, NormalizeResult, NormalizeRow, RowIssue } from "../types";

export type AdLevel = "campaign" | "ad_set" | "ad";
export type AdChannel = "meta" | "google";
type AdSource = "meta_ads" | "google_ads";

// ── Fields ─────────────────────────────────────────────────────────────────────────────────────

export function adFields(source: AdSource, level: AdLevel): FieldDef[] {
  const meta = source === "meta_ads";
  // Meta's export always carries "Reporting starts" and "Reporting ends", which with a Day breakdown are the whole
  // export's range on every row, not the row's day. They are read separately, so that a report with no Day column
  // can still be told apart from one that has it (see checkAdRecord).
  const fields: FieldDef[] = [{ key: "date", label: "Day", type: "date", required: !meta, aliases: ["day", "date"] }];
  if (meta) {
    fields.push(
      { key: "period_start", label: "Reporting starts", type: "date", aliases: ["reporting starts", "date start", "start date"] },
      { key: "period_end", label: "Reporting ends", type: "date", aliases: ["reporting ends", "date stop", "end date"] },
    );
  }
  fields.push(
    { key: "campaign_name", label: "Campaign name", type: "string", required: true, aliases: ["campaign name", "campaign"] },
    { key: "campaign_id", label: "Campaign ID", type: "id", aliases: ["campaign id"] },
  );
  if (level !== "campaign") {
    fields.push(
      { key: "ad_set_name", label: "Ad set name", type: "string", required: true, aliases: ["ad set name", "adset name", "ad set"] },
      { key: "ad_set_id", label: "Ad set ID", type: "id", aliases: ["ad set id", "adset id"] },
    );
  }
  if (level === "ad") {
    fields.push(
      { key: "ad_name", label: "Ad name", type: "string", required: true, aliases: ["ad name", "ad"] },
      { key: "ad_id", label: "Ad ID", type: "id", aliases: ["ad id"] },
    );
  }
  fields.push(
    { key: "currency", label: "Currency", type: "string", aliases: ["currency", "currency code", "account currency"] },
    {
      key: "spend",
      label: "Amount spent",
      type: "currency",
      required: true,
      nonNegative: true,
      rupeesOnly: true,
      aliases: meta ? ["amount spent inr", "amount spent", "spend", "cost"] : ["cost", "spend", "amount spent"],
    },
    { key: "impressions", label: "Impressions", type: "integer", nonNegative: true, aliases: ["impressions", "impr"] },
  );
  if (meta) fields.push({ key: "reach", label: "Reach", type: "integer", nonNegative: true, aliases: ["reach"] });
  fields.push(
    // Meta's "Link clicks" is what its CTR and CPC are built on; "Clicks (all)" also counts likes and expands.
    { key: "clicks", label: "Clicks", type: "integer", nonNegative: true, aliases: meta ? ["link clicks", "clicks all", "clicks"] : ["clicks"] },
    {
      key: "conversions",
      label: "Conversions (purchases)",
      type: "decimal",
      nonNegative: true,
      aliases: meta ? ["purchases", "website purchases", "purchase"] : ["conversions", "conv"],
    },
    {
      key: "conversion_value",
      label: "Conversion value",
      type: "currency",
      nonNegative: true,
      rupeesOnly: true,
      aliases: meta
        ? ["purchases conversion value", "website purchases conversion value", "purchase conversion value", "purchases value"]
        : ["conv value", "conversion value", "conversions value"],
    },
  );
  return fields;
}

const text = (record: MappedRecord, key: string): string | null => {
  const value = record[key];
  if (value === null || value === undefined) return null;
  const out = typeof value === "object" ? value.date : String(value).trim();
  return out === "" ? null : out;
};
const num = (record: MappedRecord, key: string): number | null => {
  const value = record[key];
  return typeof value === "number" ? value : null;
};
const day = (record: MappedRecord, key: string): string | null => {
  const value = record[key];
  return value !== null && typeof value === "object" ? value.date : null;
};

const rangeIssue = (from: string, to: string): RowIssue => ({
  code: "range_row",
  severity: "error",
  field: "date",
  message: `This row covers ${from} to ${to}, not a single day. Export again with the breakdown "Day" so each row is one day.`,
  value: `${from} to ${to}`,
});

/**
 * Rules that span fields. A row has to be one day in INR, or it can't be added to the daily figures.
 *
 * Meta's "Reporting starts/ends" are the whole export's range. When the export has a Day column they are ignored. When
 * it has none, a report of one day (start = end) is read as that day, and anything longer is rejected: the spend can't
 * be spread across days without inventing it. If "Day" was mapped by hand to the "Reporting starts" column, the ends
 * column is still there to give it away.
 */
export function checkAdRecord(record: MappedRecord): RowIssue[] {
  const issues: RowIssue[] = [];
  const date = day(record, "date");
  const start = day(record, "period_start");
  const end = day(record, "period_end");

  if (date) {
    if (end && !start && end !== date) issues.push(rangeIssue(date, end));
  } else if (start && end) {
    if (start === end) record.date = record.period_start; // a one-day report: the day is the start
    else issues.push(rangeIssue(start, end));
  } else {
    issues.push({ code: "required_missing", severity: "error", field: "date", message: "Day is required" });
  }

  const currency = text(record, "currency")?.toUpperCase();
  if (currency && currency !== "INR") {
    issues.push({ code: "currency", severity: "error", field: "currency", message: `This row is in ${currency}. Only INR is supported.`, value: currency });
  }
  for (const [key, label] of [["campaign_id", "campaign ID"], ["ad_set_id", "ad set ID"], ["ad_id", "ad ID"]] as const) {
    const id = text(record, key);
    if (id && SHORTENED_NUMBER.test(id)) {
      issues.push({
        code: "id_shortened",
        severity: "error",
        field: key,
        message: `"${id}" is a number Excel has shortened, so the real ${label} is lost (two campaigns could read the same). Download the report again and open it as a CSV, or format the column as text first.`,
        value: id,
      });
    }
  }
  return issues;
}

/** Platform ids are 15 to 18 digits long: Excel turns them into 1.20211E+14 when a CSV is opened and saved. */
const SHORTENED_NUMBER = /^\d+(?:\.\d+)?e[+-]?\d+$/i;

// ── Reading rows ───────────────────────────────────────────────────────────────────────────────

/** A campaign, ad set or ad as an export names it: by its id when the export has that column, else by its name. */
export type Identity = { key: string; name: string; hasId: boolean };

export type AdDraft = {
  campaign: Identity;
  adSet: Identity | null;
  ad: Identity | null;
  date: string;
  firstRow: number;
  spend: number;
  impressions: number;
  reach: number;
  clicks: number;
  /** Null when no row said: not reported, which is different from none. */
  conversions: number | null;
  conversionValue: number | null;
};

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const addNullable = (a: number | null, b: number | null): number | null => (a === null && b === null ? null : (a ?? 0) + (b ?? 0));

export function draftKey(draft: Pick<AdDraft, "campaign" | "adSet" | "ad" | "date">, level: AdLevel): string {
  const id = level === "campaign" ? draft.campaign.key : level === "ad_set" ? `${draft.campaign.key}\u0001${draft.adSet?.key}` : `${draft.campaign.key}\u0001${draft.adSet?.key}\u0001${draft.ad?.key}`;
  return `${id}\u0002${draft.date}`;
}

/** Turns rows into one draft per campaign (or ad set, or ad) and day, adding up rows that share one. */
export function buildAdDrafts(rows: NormalizeRow[], level: AdLevel): { drafts: AdDraft[]; problems: LoadProblem[] } {
  const drafts = new Map<string, AdDraft>();
  const problems: LoadProblem[] = [];

  for (const { rowNumber, record } of rows) {
    const date = day(record, "date");
    const campaignName = text(record, "campaign_name");
    if (!date || !campaignName) {
      problems.push({ row: rowNumber, message: "No day or campaign name, so the row was left out." });
      continue;
    }
    const identity = (idKey: string, nameKey: string): Identity | null => {
      const name = text(record, nameKey);
      const id = text(record, idKey);
      return name === null && id === null ? null : { key: id ?? name!, name: name ?? id!, hasId: id !== null };
    };
    const campaignId = text(record, "campaign_id");
    const adSet = level === "campaign" ? null : identity("ad_set_id", "ad_set_name");
    const ad = level === "ad" ? identity("ad_id", "ad_name") : null;
    if ((level !== "campaign" && !adSet) || (level === "ad" && !ad)) {
      problems.push({ row: rowNumber, message: level === "ad" ? "No ad set or ad name, so the row was left out." : "No ad set name, so the row was left out." });
      continue;
    }

    const draft: AdDraft = {
      campaign: { key: campaignId ?? campaignName, name: campaignName, hasId: campaignId !== null },
      adSet,
      ad,
      date,
      firstRow: rowNumber,
      spend: num(record, "spend") ?? 0,
      impressions: num(record, "impressions") ?? 0,
      reach: num(record, "reach") ?? 0,
      clicks: num(record, "clicks") ?? 0,
      conversions: num(record, "conversions"),
      conversionValue: num(record, "conversion_value"),
    };
    const key = draftKey(draft, level);
    const known = drafts.get(key);
    if (!known) {
      drafts.set(key, draft);
      continue;
    }
    known.spend = round2(known.spend + draft.spend);
    known.impressions += draft.impressions;
    known.reach += draft.reach; // not a true unique reach once rows are added; the dashboards don't use it
    known.clicks += draft.clicks;
    known.conversions = addNullable(known.conversions, draft.conversions);
    known.conversionValue = addNullable(known.conversionValue, draft.conversionValue);
  }
  return { drafts: [...drafts.values()], problems };
}

// ── Loading ────────────────────────────────────────────────────────────────────────────────────

const asDate = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

function metricData(draft: AdDraft) {
  return {
    spend: round2(draft.spend),
    impressions: draft.impressions,
    reach: draft.reach,
    clicks: draft.clicks,
    conversions: draft.conversions === null ? null : round2(draft.conversions),
    conversionValue: draft.conversionValue === null ? null : round2(draft.conversionValue),
  };
}

type Ids = { campaignId: string; adSetId: string | null; adId: string | null };

type Wanted = Identity & { scope: string };
type StoredIdentity = { id: string; scope: string; key: string; name: string };

/**
 * Matches what a file names to what is already stored, so one campaign (ad set, ad) isn't stored twice because one export
 * carries its id and another only its name, which would count its spend twice. By key first. Then a name-only entry matches
 * the one stored row with that name (that row was keyed by an id), and an entry with an id matches a row that was first
 * stored by its name. Two stored rows with the same name are never guessed between, and two different ids are never merged
 * (Meta lets two campaigns share a name). The result maps each wanted entry's `scope` + key to the stored id.
 */
export function matchIdentities(wanted: readonly Wanted[], stored: readonly StoredIdentity[]): Map<string, string> {
  const slot = (scope: string, key: string) => `${scope}\u0001${key}`;
  const byKey = new Map(stored.map((row) => [slot(row.scope, row.key), row]));
  const byName = new Map<string, StoredIdentity[]>();
  for (const row of stored) byName.set(slot(row.scope, row.name), [...(byName.get(slot(row.scope, row.name)) ?? []), row]);

  const matched = new Map<string, string>();
  const claimed = new Set<string>();
  for (const item of wanted) {
    let row = byKey.get(slot(item.scope, item.key));
    if (!row) {
      const same = (byName.get(slot(item.scope, item.name)) ?? []).filter((candidate) => !claimed.has(candidate.id));
      row = item.hasId ? same.find((candidate) => candidate.key === candidate.name) : same.length === 1 ? same[0] : undefined;
      if (row) claimed.add(row.id);
    }
    if (row) matched.set(slot(item.scope, item.key), row.id);
  }
  return matched;
}

export type IdentityChange = { id: string; key: string; name: string; before: { key: string; name: string } };

/**
 * What to change on the stored rows that a file's entries were matched to, so a campaign (ad set, ad) that was renamed, or first stored by its name
 * and now has an id, stays ONE row instead of becoming a second one that counts its days twice. An entry with an id takes its id onto a row that was
 * keyed by its name, and brings the row's name up to the latest one. An entry without an id never changes anything (it has nothing to add).
 */
export function identityChanges(wanted: readonly Wanted[], stored: readonly StoredIdentity[], matched: ReadonlyMap<string, string>): IdentityChange[] {
  const byId = new Map(stored.map((row) => [row.id, row]));
  const changes = new Map<string, IdentityChange>();
  for (const item of wanted) {
    if (!item.hasId) continue;
    const row = byId.get(matched.get(`${item.scope}\u0001${item.key}`) ?? "");
    if (!row || changes.has(row.id)) continue;
    const key = row.key === row.name ? item.key : row.key; // only a row that was keyed by its name takes an id
    const name = item.name;
    if (key !== row.key || name !== row.name) changes.set(row.id, { id: row.id, key, name, before: { key: row.key, name: row.name } });
  }
  return [...changes.values()];
}

export async function loadAds(ctx: NormalizeContext, rows: NormalizeRow[], target: { channel: AdChannel; level: AdLevel }): Promise<NormalizeResult> {
  const { tx, businessId, importId, strategy } = ctx;
  const { level } = target;
  const { drafts, problems } = buildAdDrafts(rows, level);
  const result: NormalizeResult = { created: 0, updated: 0, skipped: problems.length, problems };
  if (drafts.length === 0) return result;
  const ledger = new Ledger(tx, importId);

  // Channel.
  let channel = await tx.marketingChannel.findUnique({ where: { businessId_name: { businessId, name: target.channel } } });
  if (!channel) {
    channel = await tx.marketingChannel.create({ data: { businessId, name: target.channel } });
    await ledger.created("marketingChannel", [channel.id]);
  }
  const channelId = channel.id;

  // Campaigns: find the ones we know (by id, or by name when one side has no id), create the rest.
  const adSetKey = (parentId: string, key: string) => `${parentId}\u0001${key}`;
  const campaignWanted = new Map<string, Identity>();
  for (const draft of drafts) campaignWanted.set(draft.campaign.key, draft.campaign);
  const storedCampaigns = await tx.campaign.findMany({
    where: { channelId, OR: [{ externalCampaignId: { in: [...campaignWanted.keys()] } }, { name: { in: [...campaignWanted.values()].map((item) => item.name) } }] },
    select: { id: true, externalCampaignId: true, name: true },
  });
  const matchedCampaigns = matchIdentities(
    [...campaignWanted.values()].map((item) => ({ ...item, scope: channelId })),
    storedCampaigns.map((row) => ({ id: row.id, scope: channelId, key: row.externalCampaignId, name: row.name })),
  );
  const campaigns = new Map<string, string>();
  for (const key of campaignWanted.keys()) {
    const id = matchedCampaigns.get(adSetKey(channelId, key));
    if (id) campaigns.set(key, id);
  }
  for (const change of identityChanges(
    [...campaignWanted.values()].map((item) => ({ ...item, scope: channelId })),
    storedCampaigns.map((row) => ({ id: row.id, scope: channelId, key: row.externalCampaignId, name: row.name })),
    matchedCampaigns,
  )) {
    await ledger.updated("campaign", [{ id: change.id, before: snapshot({ externalCampaignId: change.before.key, name: change.before.name }) }]);
    await tx.campaign.update({ where: { id: change.id }, data: { externalCampaignId: change.key, name: change.name } });
  }
  const newCampaigns = [...campaignWanted].filter(([key]) => !campaigns.has(key));
  if (newCampaigns.length > 0) {
    const created = await tx.campaign.createManyAndReturn({
      data: newCampaigns.map(([key, item]) => ({ channelId, externalCampaignId: key, name: item.name })),
      select: { id: true, externalCampaignId: true },
    });
    await ledger.created("campaign", created.map((row) => row.id));
    for (const row of created) campaigns.set(row.externalCampaignId, row.id);
  }

  // Ad sets (campaign + ad set), then ads (ad set + ad), matched the same way.
  const adSets = new Map<string, string>();
  if (level !== "campaign") {
    const wanted = new Map<string, Wanted>();
    for (const draft of drafts) {
      const campaignId = campaigns.get(draft.campaign.key)!;
      wanted.set(adSetKey(campaignId, draft.adSet!.key), { ...draft.adSet!, scope: campaignId });
    }
    for (const group of chunk([...wanted.values()], 2000)) {
      const found = await tx.adSet.findMany({
        where: {
          campaignId: { in: [...new Set(group.map((item) => item.scope))] },
          OR: [{ externalAdSetId: { in: group.map((item) => item.key) } }, { name: { in: group.map((item) => item.name) } }],
        },
        select: { id: true, campaignId: true, externalAdSetId: true, name: true },
      });
      const storedSets = found.map((row) => ({ id: row.id, scope: row.campaignId, key: row.externalAdSetId, name: row.name }));
      const matched = matchIdentities(group, storedSets);
      for (const [slot, id] of matched) adSets.set(slot, id);
      for (const change of identityChanges(group, storedSets, matched)) {
        await ledger.updated("adSet", [{ id: change.id, before: snapshot({ externalAdSetId: change.before.key, name: change.before.name }) }]);
        await tx.adSet.update({ where: { id: change.id }, data: { externalAdSetId: change.key, name: change.name } });
      }
    }
    const missing = [...wanted].filter(([slot]) => !adSets.has(slot)).map(([, item]) => item);
    if (missing.length > 0) {
      const created = await tx.adSet.createManyAndReturn({
        data: missing.map((item) => ({ campaignId: item.scope, externalAdSetId: item.key, name: item.name })),
        select: { id: true, campaignId: true, externalAdSetId: true },
      });
      await ledger.created("adSet", created.map((row) => row.id));
      for (const row of created) adSets.set(adSetKey(row.campaignId, row.externalAdSetId), row.id);
    }
  }

  const ads = new Map<string, string>();
  if (level === "ad") {
    const wanted = new Map<string, Wanted>();
    for (const draft of drafts) {
      const adSetId = adSets.get(adSetKey(campaigns.get(draft.campaign.key)!, draft.adSet!.key))!;
      wanted.set(adSetKey(adSetId, draft.ad!.key), { ...draft.ad!, scope: adSetId });
    }
    for (const group of chunk([...wanted.values()], 2000)) {
      const found = await tx.ad.findMany({
        where: {
          adSetId: { in: [...new Set(group.map((item) => item.scope))] },
          OR: [{ externalAdId: { in: group.map((item) => item.key) } }, { name: { in: group.map((item) => item.name) } }],
        },
        select: { id: true, adSetId: true, externalAdId: true, name: true },
      });
      const storedAds = found.map((row) => ({ id: row.id, scope: row.adSetId, key: row.externalAdId, name: row.name }));
      const matched = matchIdentities(group, storedAds);
      for (const [slot, id] of matched) ads.set(slot, id);
      for (const change of identityChanges(group, storedAds, matched)) {
        await ledger.updated("ad", [{ id: change.id, before: snapshot({ externalAdId: change.before.key, name: change.before.name }) }]);
        await tx.ad.update({ where: { id: change.id }, data: { externalAdId: change.key, name: change.name } });
      }
    }
    const missing = [...wanted].filter(([slot]) => !ads.has(slot)).map(([, item]) => item);
    if (missing.length > 0) {
      const created = await tx.ad.createManyAndReturn({
        data: missing.map((item) => ({ adSetId: item.scope, externalAdId: item.key, name: item.name })),
        select: { id: true, adSetId: true, externalAdId: true },
      });
      await ledger.created("ad", created.map((row) => row.id));
      for (const row of created) ads.set(adSetKey(row.adSetId, row.externalAdId), row.id);
    }
  }

  // The ids a metric row belongs to, from the top down. Every row carries its campaign (and ad set), so a campaign's
  // figures can be found whatever depth the file was at.
  const idsOf = (draft: AdDraft): Ids => {
    const campaignId = campaigns.get(draft.campaign.key)!;
    const adSetId = draft.adSet ? adSets.get(adSetKey(campaignId, draft.adSet.key))! : null;
    const adId = draft.ad && adSetId ? ads.get(adSetKey(adSetId, draft.ad.key))! : null;
    return { campaignId, adSetId, adId };
  };
  const ownId = (ids: Ids) => (level === "campaign" ? ids.campaignId : level === "ad_set" ? ids.adSetId! : ids.adId!);
  const idColumn = level === "campaign" ? "campaignId" : level === "ad_set" ? "adSetId" : "adId";

  // Metric rows: which of these days already exist?
  const dates = [...new Set(drafts.map((draft) => draft.date))].map(asDate);
  const owners = [...new Set(drafts.map((draft) => ownId(idsOf(draft))))];
  const existing = new Map<string, Prisma.AdMetricGetPayload<object>>();
  for (const group of chunk(owners, 2000)) {
    const found = await tx.adMetric.findMany({ where: { level, [idColumn]: { in: group }, date: { in: dates } } });
    for (const row of found) existing.set(`${row[idColumn]}\u0002${row.date.toISOString().slice(0, 10)}`, row);
  }
  const keyOf = (draft: AdDraft) => `${ownId(idsOf(draft))}\u0002${draft.date}`;

  // A row this very import already wrote (a day split across two chunks) is added to, not replaced or skipped.
  const own = new Set<string>();
  const existingIds = [...existing.values()].map((row) => row.id);
  for (const group of chunk(existingIds)) {
    for (const effect of await tx.importEffect.findMany({ where: { importId, entity: "adMetric", entityId: { in: group } }, select: { entityId: true } })) own.add(effect.entityId);
  }

  const fresh = drafts.filter((draft) => !existing.has(keyOf(draft)));
  if (fresh.length > 0) {
    const created = await tx.adMetric.createManyAndReturn({
      data: fresh.map((draft) => ({ level, ...idsOf(draft), date: asDate(draft.date), ...metricData(draft) })),
      select: { id: true },
    });
    await ledger.created("adMetric", created.map((row) => row.id));
    result.created += created.length;
  }

  const known = drafts.filter((draft) => existing.has(keyOf(draft)));
  const foreign = known.filter((draft) => !own.has(existing.get(keyOf(draft))!.id));
  const mine = known.filter((draft) => own.has(existing.get(keyOf(draft))!.id));

  for (const draft of mine) {
    const row = existing.get(keyOf(draft))!;
    const data = metricData(draft);
    await tx.adMetric.update({
      where: { id: row.id },
      data: {
        spend: round2(Number(row.spend) + data.spend),
        impressions: row.impressions + data.impressions,
        reach: row.reach + data.reach,
        clicks: row.clicks + data.clicks,
        conversions: addNullable(row.conversions === null ? null : Number(row.conversions), data.conversions),
        conversionValue: addNullable(row.conversionValue === null ? null : Number(row.conversionValue), data.conversionValue),
      },
    });
  }

  if (strategy === "skip_existing") {
    result.skipped += foreign.length;
    return result;
  }
  if (foreign.length > 0) {
    await ledger.updated("adMetric", foreign.map((draft) => ({ id: existing.get(keyOf(draft))!.id, before: snapshot(existing.get(keyOf(draft))) })));
    for (const draft of foreign) await tx.adMetric.update({ where: { id: existing.get(keyOf(draft))!.id }, data: metricData(draft) });
    result.updated += foreign.length;
  }
  return result;
}

// ── Undoing ────────────────────────────────────────────────────────────────────────────────────

/** Puts back the days this import changed, removes the ones it added, then any campaign, ad set, ad or channel it created that nothing uses now. */
export async function rollbackAds({ tx, importId }: { tx: Prisma.TransactionClient; businessId: string; importId: string }): Promise<void> {
  const metrics = await effectsOf(tx, importId, "adMetric");
  for (const group of chunk(metrics.filter((entry) => entry.action === "updated"))) {
    for (const effect of group) {
      const before = effect.before as Record<string, unknown> | null;
      if (!before) continue;
      const { id: _id, ...scalars } = before;
      void _id;
      await tx.adMetric.updateMany({ where: { id: effect.entityId }, data: scalars as Prisma.AdMetricUncheckedUpdateManyInput });
    }
  }
  for (const ids of chunk(metrics.filter((entry) => entry.action === "created").map((entry) => entry.entityId))) {
    await tx.adMetric.deleteMany({ where: { id: { in: ids } } });
  }

  // Campaigns, ad sets and ads whose name (or id) this import changed go back to how they were. An id goes back only if nothing else holds it now.
  const restore = async (entity: "campaign" | "adSet" | "ad") => {
    for (const effect of (await effectsOf(tx, importId, entity)).filter((entry) => entry.action === "updated")) {
      const before = effect.before as Record<string, string> | null;
      if (!before) continue;
      if (entity === "campaign") {
        const row = await tx.campaign.findUnique({ where: { id: effect.entityId }, select: { channelId: true } });
        if (!row) continue;
        const taken = await tx.campaign.findFirst({ where: { channelId: row.channelId, externalCampaignId: before.externalCampaignId, id: { not: effect.entityId } }, select: { id: true } });
        await tx.campaign.update({ where: { id: effect.entityId }, data: { name: before.name, ...(taken ? {} : { externalCampaignId: before.externalCampaignId }) } });
      } else if (entity === "adSet") {
        const row = await tx.adSet.findUnique({ where: { id: effect.entityId }, select: { campaignId: true } });
        if (!row) continue;
        const taken = await tx.adSet.findFirst({ where: { campaignId: row.campaignId, externalAdSetId: before.externalAdSetId, id: { not: effect.entityId } }, select: { id: true } });
        await tx.adSet.update({ where: { id: effect.entityId }, data: { name: before.name, ...(taken ? {} : { externalAdSetId: before.externalAdSetId }) } });
      } else {
        const row = await tx.ad.findUnique({ where: { id: effect.entityId }, select: { adSetId: true } });
        if (!row) continue;
        const taken = await tx.ad.findFirst({ where: { adSetId: row.adSetId, externalAdId: before.externalAdId, id: { not: effect.entityId } }, select: { id: true } });
        await tx.ad.update({ where: { id: effect.entityId }, data: { name: before.name, ...(taken ? {} : { externalAdId: before.externalAdId }) } });
      }
    }
  };
  await restore("ad");
  await restore("adSet");
  await restore("campaign");

  const created = async (entity: "ad" | "adSet" | "campaign" | "marketingChannel") => (await effectsOf(tx, importId, entity)).filter((entry) => entry.action === "created").map((entry) => entry.entityId);
  for (const ids of chunk(await created("ad"))) await tx.ad.deleteMany({ where: { id: { in: ids }, adMetrics: { none: {} } } });
  for (const ids of chunk(await created("adSet"))) await tx.adSet.deleteMany({ where: { id: { in: ids }, adMetrics: { none: {} }, ads: { none: {} } } });
  for (const ids of chunk(await created("campaign"))) await tx.campaign.deleteMany({ where: { id: { in: ids }, adMetrics: { none: {} }, adSets: { none: {} } } });
  for (const ids of chunk(await created("marketingChannel"))) await tx.marketingChannel.deleteMany({ where: { id: { in: ids }, campaigns: { none: {} } } });
  await clearEffects(tx, importId);
}

// ── The definitions ────────────────────────────────────────────────────────────────────────────

const GROUP_KEYS: Record<AdLevel, string[]> = {
  campaign: ["date", "campaign_id", "campaign_name"],
  ad_set: ["date", "campaign_id", "campaign_name", "ad_set_id", "ad_set_name"],
  ad: ["date", "campaign_id", "campaign_name", "ad_set_id", "ad_set_name", "ad_id", "ad_name"],
};

function define(source: AdSource, reportType: string, label: string, channel: AdChannel, level: AdLevel): ImportDefinition {
  return {
    source,
    reportType,
    label,
    fields: adFields(source, level),
    dateField: "date",
    // Rows for one day of one campaign (ad set, ad) are loaded together, so they are added up in one place.
    groupKey: GROUP_KEYS[level],
    checkRecord: checkAdRecord,
    normalize: (ctx, rows) => loadAds(ctx, rows, { channel, level }),
    rollback: rollbackAds,
  };
}

export const META_CAMPAIGNS = define("meta_ads", "campaign_performance", "Campaign performance", "meta", "campaign");
export const META_AD_SETS = define("meta_ads", "ad_set_performance", "Ad set performance", "meta", "ad_set");
export const META_ADS = define("meta_ads", "ad_performance", "Ad performance", "meta", "ad");
export const GOOGLE_CAMPAIGNS = define("google_ads", "campaign_performance", "Campaign performance", "google", "campaign");
