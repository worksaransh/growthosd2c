import { describe, expect, it } from "vitest";
import { inferColumns } from "../infer";
import { suggestMapping } from "../mapping";
import type { MappedRecord, NormalizeRow, ParsedDate } from "../types";
import { GOOGLE_CAMPAIGNS, META_ADS, META_AD_SETS, META_CAMPAIGNS, buildAdDrafts, checkAdRecord, draftKey, identityChanges, matchIdentities } from "./ads";

const D = (date: string): ParsedDate => ({ date });
const row = (rowNumber: number, record: MappedRecord): NormalizeRow => ({ rowNumber, record });

describe("column mapping for a Meta Ads Manager export with a Day breakdown", () => {
  const headers = [
    "Day", "Campaign name", "Ad set name", "Delivery", "Reporting starts", "Reporting ends", "Amount spent (INR)", "Impressions", "Reach", "Link clicks",
    "Clicks (all)", "CTR (link click-through rate)", "CPC (cost per link click)", "CPM (cost per 1,000 impressions)", "Purchases", "Purchases conversion value",
    "Purchase ROAS (return on ad spend)", "Results", "Cost per result",
  ];
  const rows = [["2026-10-01", "Company | Gel Pens", "Broad", "active", "2026-08-03", "2026-10-31", "5,200.50", "38,000", "24,000", "640", "700", "1.68", "8.12", "136.85", "17", "8,840.00", "1.70", "17", "305.91"]];
  const columns = inferColumns(headers, rows);

  it.each([
    [META_AD_SETS, "date", "Day"],
    [META_AD_SETS, "period_start", "Reporting starts"],
    [META_AD_SETS, "period_end", "Reporting ends"],
    [META_AD_SETS, "campaign_name", "Campaign name"],
    [META_AD_SETS, "ad_set_name", "Ad set name"],
    [META_AD_SETS, "spend", "Amount spent (INR)"],
    [META_AD_SETS, "impressions", "Impressions"],
    [META_AD_SETS, "reach", "Reach"],
    [META_AD_SETS, "clicks", "Link clicks"], // not "Clicks (all)": Meta's CTR and CPC are built on link clicks
    [META_AD_SETS, "conversions", "Purchases"],
    [META_AD_SETS, "conversion_value", "Purchases conversion value"],
  ])("maps %#: %s → %s", (definition, field, header) => {
    expect(suggestMapping(definition, columns).map[field]).toBe(header);
  });

  it("doesn't mistake Results for purchases (what a result is depends on the campaign's objective)", () => {
    const { map } = suggestMapping(META_CAMPAIGNS, columns);
    expect(Object.values(map)).not.toContain("Results");
  });

  it("has the campaign report ask for a campaign only, the ad set one for an ad set too, and the ad one for an ad", () => {
    const required = (definition: typeof META_ADS) => definition.fields.filter((field) => field.required).map((field) => field.key);
    expect(required(META_CAMPAIGNS)).toEqual(["campaign_name", "spend"]);
    expect(required(META_AD_SETS)).toEqual(["campaign_name", "ad_set_name", "spend"]);
    expect(required(META_ADS)).toEqual(["campaign_name", "ad_set_name", "ad_name", "spend"]);
  });
});

describe("column mapping for a Google Ads campaign report", () => {
  const headers = ["Day", "Campaign", "Campaign ID", "Campaign status", "Currency code", "Cost", "Impressions", "Clicks", "CTR", "Avg. CPC", "Conversions", "Conv. value", "Cost / conv.", "Conv. value / cost"];
  const rows = [["2026-10-01", "Search | Brand", "20987650001", "Enabled", "INR", "905.00", "7,500", "100", "1.33%", "9.05", "9.12", "4,380.00", "99.23", "4.84"]];
  const { map } = suggestMapping(GOOGLE_CAMPAIGNS, inferColumns(headers, rows));

  it.each([
    ["date", "Day"],
    ["campaign_name", "Campaign"],
    ["campaign_id", "Campaign ID"],
    ["currency", "Currency code"],
    ["spend", "Cost"],
    ["impressions", "Impressions"],
    ["clicks", "Clicks"],
    ["conversions", "Conversions"],
    ["conversion_value", "Conv. value"],
  ])("maps %s to %s", (field, header) => {
    expect(map[field]).toBe(header);
  });

  it("asks for the day, because a report without one can't be spread over days", () => {
    expect(GOOGLE_CAMPAIGNS.fields.find((field) => field.key === "date")?.required).toBe(true);
    expect(META_CAMPAIGNS.fields.find((field) => field.key === "date")?.required).toBe(false); // Meta can also give a one-day report as start = end
  });
});

describe("the record check", () => {
  it("accepts a day inside a longer reporting range when the export has a Day column", () => {
    const record: MappedRecord = { date: D("2026-10-05"), period_start: D("2026-08-03"), period_end: D("2026-10-31"), spend: 10 };
    expect(checkAdRecord(record)).toEqual([]);
  });

  it("rejects a report that covers a range, with no Day column, and says how to export it again", () => {
    const issues = checkAdRecord({ date: null, period_start: D("2026-10-01"), period_end: D("2026-10-31") });
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ code: "range_row", severity: "error", value: "2026-10-01 to 2026-10-31" });
    expect(issues[0].message).toMatch(/breakdown "Day"/);
  });

  it("reads a report of a single day as that day", () => {
    const record: MappedRecord = { date: null, period_start: D("2026-10-05"), period_end: D("2026-10-05") };
    expect(checkAdRecord(record)).toEqual([]);
    expect(record.date).toEqual(D("2026-10-05"));
  });

  it("catches a Day column that was mapped by hand to Reporting starts, when the range is still there to give it away", () => {
    expect(checkAdRecord({ date: D("2026-10-01"), period_start: null, period_end: D("2026-10-31") })[0]).toMatchObject({ code: "range_row" });
  });

  it("needs some day from somewhere", () => {
    expect(checkAdRecord({ date: null, period_start: null, period_end: null })).toEqual([{ code: "required_missing", severity: "error", field: "date", message: "Day is required" }]);
  });

  it("refuses another currency rather than add rupees and dollars", () => {
    const issues = checkAdRecord({ date: D("2026-10-01"), currency: "usd" });
    expect(issues).toEqual([{ code: "currency", severity: "error", field: "currency", message: "This row is in USD. Only INR is supported.", value: "USD" }]);
    expect(checkAdRecord({ date: D("2026-10-01"), currency: "INR" })).toEqual([]);
  });
});

describe("building drafts from rows", () => {
  const base = (overrides: MappedRecord): MappedRecord => ({ date: D("2026-10-01"), campaign_name: "Spring", spend: 100, impressions: 1000, clicks: 10, ...overrides });

  it("adds up rows for the same campaign and day, as a report with an extra breakdown has", () => {
    const { drafts, problems } = buildAdDrafts(
      [row(2, base({ spend: 60.25, impressions: 600, clicks: 6, conversions: 1, conversion_value: 500 })), row(3, base({ spend: 39.75, impressions: 400, clicks: 4, conversions: 2, conversion_value: 700 }))],
      "campaign",
    );
    expect(problems).toEqual([]);
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({ spend: 100, impressions: 1000, clicks: 10, conversions: 3, conversionValue: 1200, firstRow: 2 });
  });

  it("keeps different days and different campaigns apart", () => {
    const { drafts } = buildAdDrafts([row(2, base({})), row(3, base({ date: D("2026-10-02") })), row(4, base({ campaign_name: "Autumn" }))], "campaign");
    expect(drafts).toHaveLength(3);
  });

  it("keeps 'not reported' apart from zero: a file with no conversions columns says nothing about conversions", () => {
    const { drafts } = buildAdDrafts([row(2, base({}))], "campaign");
    expect(drafts[0].conversions).toBeNull();
    expect(drafts[0].conversionValue).toBeNull();
    const reported = buildAdDrafts([row(2, base({ conversions: 0, conversion_value: 0 }))], "campaign").drafts[0];
    expect(reported.conversions).toBe(0);
  });

  it("identifies a campaign by its id when the export has one, and by its name otherwise", () => {
    const withId = buildAdDrafts([row(2, base({ campaign_id: "555" }))], "campaign").drafts[0];
    expect(withId.campaign).toEqual({ key: "555", name: "Spring", hasId: true });
    const without = buildAdDrafts([row(2, base({}))], "campaign").drafts[0];
    expect(without.campaign).toEqual({ key: "Spring", name: "Spring", hasId: false });
  });

  it("splits ad sets of one campaign, and leaves a row out when its level's name is missing", () => {
    const { drafts, problems } = buildAdDrafts(
      [row(2, base({ ad_set_name: "Broad" })), row(3, base({ ad_set_name: "Interest" })), row(4, base({}))],
      "ad_set",
    );
    expect(drafts.map((draft) => draft.adSet?.name).sort()).toEqual(["Broad", "Interest"]);
    expect(problems).toEqual([{ row: 4, message: "No ad set name, so the row was left out." }]);
  });

  it("gives each draft a key made of its level's identity and the day", () => {
    const [draft] = buildAdDrafts([row(2, base({ campaign_id: "9", ad_set_name: "Broad", ad_name: "Video 1" }))], "ad").drafts;
    expect(draftKey(draft, "campaign")).toBe(`9\u00022026-10-01`);
    expect(draftKey(draft, "ad_set")).not.toBe(draftKey(draft, "ad"));
  });

  it("leaves out a row with no day or no campaign", () => {
    const { drafts, problems } = buildAdDrafts([row(2, base({ campaign_name: null })), row(3, base({ date: null }))], "campaign");
    expect(drafts).toEqual([]);
    expect(problems).toHaveLength(2);
  });
});

describe("matching a campaign named by id in one export and by name in another", () => {
  const stored = (id: string, key: string, name: string) => ({ id, scope: "channel", key, name });
  const wanted = (key: string, name: string, hasId: boolean) => ({ key, name, hasId, scope: "channel" });
  const slot = (key: string) => `channel\u0001${key}`;

  it("matches by key first", () => {
    const matched = matchIdentities([wanted("555", "Spring", true)], [stored("c1", "555", "Spring"), stored("c2", "Spring", "Spring")]);
    expect(matched.get(slot("555"))).toBe("c1");
  });

  it("matches a name-only entry to the one stored campaign with that name, which was keyed by its id", () => {
    expect(matchIdentities([wanted("Spring", "Spring", false)], [stored("c1", "555", "Spring")]).get(slot("Spring"))).toBe("c1");
  });

  it("matches an entry with an id to a campaign first stored by its name", () => {
    expect(matchIdentities([wanted("555", "Spring", true)], [stored("c1", "Spring", "Spring")]).get(slot("555"))).toBe("c1");
  });

  it("never merges two different ids that happen to share a name, and never guesses between two stored ones", () => {
    expect(matchIdentities([wanted("999", "Spring", true)], [stored("c1", "555", "Spring")]).size).toBe(0);
    expect(matchIdentities([wanted("Spring", "Spring", false)], [stored("c1", "555", "Spring"), stored("c2", "556", "Spring")]).size).toBe(0);
  });

  it("gives one stored campaign to only one name-matched entry", () => {
    const matched = matchIdentities([wanted("Spring", "Spring", false), wanted("Spring ", "Spring", false)], [stored("c1", "555", "Spring")]);
    expect(matched.size).toBe(1);
  });

  it("finds nothing for a campaign that was never stored", () => {
    expect(matchIdentities([wanted("Autumn", "Autumn", false)], [stored("c1", "555", "Spring")]).size).toBe(0);
  });
});

describe("identityChanges", () => {
  const stored = [
    { id: "c1", scope: "ch", key: "Spring", name: "Spring" }, // first stored by its name
    { id: "c2", scope: "ch", key: "555", name: "Spring sale" }, // stored with its id
  ];
  const matchedFor = (items: { key: string; name: string; hasId: boolean }[]) => {
    const wanted = items.map((item) => ({ ...item, scope: "ch" }));
    return { wanted, matched: matchIdentities(wanted, stored) };
  };

  it("gives a row that was keyed by its name the id, and the latest name", () => {
    const { wanted, matched } = matchedFor([{ key: "111", name: "Spring", hasId: true }]);
    expect(identityChanges(wanted, stored, matched)).toEqual([{ id: "c1", key: "111", name: "Spring", before: { key: "Spring", name: "Spring" } }]);
  });

  it("keeps a renamed campaign as one row: same id, new name", () => {
    const { wanted, matched } = matchedFor([{ key: "555", name: "Summer sale", hasId: true }]);
    expect(identityChanges(wanted, stored, matched)).toEqual([{ id: "c2", key: "555", name: "Summer sale", before: { key: "555", name: "Spring sale" } }]);
  });

  it("changes nothing when nothing differs, or when the entry has no id", () => {
    const same = matchedFor([{ key: "555", name: "Spring sale", hasId: true }]);
    expect(identityChanges(same.wanted, stored, same.matched)).toEqual([]);
    const nameOnly = matchedFor([{ key: "Spring", name: "Spring", hasId: false }]);
    expect(identityChanges(nameOnly.wanted, stored, nameOnly.matched)).toEqual([]);
  });

  it("never gives an id to a row that already has a different one", () => {
    const wanted = [{ key: "999", name: "Spring sale", hasId: true, scope: "ch" }];
    expect(identityChanges(wanted, stored, matchIdentities(wanted, stored))).toEqual([]);
  });
});

describe("checkAdRecord: ids that Excel has shortened", () => {
  const record = (over: Record<string, string>) => ({ date: { date: "2026-10-01", instant: null }, ...over }) as never;

  it("refuses a shortened campaign, ad set or ad id", () => {
    for (const [field, value] of [["campaign_id", "1.20211E+14"], ["ad_set_id", "1.2E+17"], ["ad_id", "5e+16"]] as const) {
      const issues = checkAdRecord(record({ [field]: value }));
      expect(issues.map((issue) => [issue.code, issue.field]), field).toContainEqual(["id_shortened", field]);
    }
  });

  it("accepts the real ids", () => {
    expect(checkAdRecord(record({ campaign_id: "120211000000104" })).filter((issue) => issue.code === "id_shortened")).toEqual([]);
  });
});
