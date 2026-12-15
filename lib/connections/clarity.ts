// Microsoft Clarity, read through its Data Export API with a project's read-only export token. Clarity only gives the last 1 to 3 days per request, at
// most 10 requests a project a day, 1,000 rows each with no paging, in UTC. So the app reads the last 24 hours once a day and keeps what it gets, which
// is how a history builds up. Two breakdowns are read: by device (Traffic adds up across devices) and by page (where the behavior signals sit).
// Only Traffic's field names are documented on Microsoft's page, so rows are stored as received and nothing else is reshaped here.
import { realHttp, requestJson, type Http } from "./http";
import { ConnectorError, type CollectContext, type Connector, type SyncJob, type VerifyResult } from "./types";

const BASE = "https://www.clarity.ms/export-data/api/v1/project-live-insights";

export type Breakdown = "device" | "url";
const DIMENSION: Record<Breakdown, string> = { device: "Device", url: "URL" };

export type ClarityRow = { breakdown: Breakdown; metric: string; dimension: string; data: Record<string, unknown> };

type Metric = { metricName?: unknown; information?: unknown };

/** Clarity's answer as one row per metric and breakdown value. Anything that isn't the documented shape is skipped, never guessed at. */
export function flatten(breakdown: Breakdown, body: unknown): ClarityRow[] {
  if (!Array.isArray(body)) return [];
  const rows: ClarityRow[] = [];
  for (const metric of body as Metric[]) {
    if (typeof metric?.metricName !== "string" || !Array.isArray(metric.information)) continue;
    for (const entry of metric.information) {
      if (entry === null || typeof entry !== "object" || Array.isArray(entry)) continue;
      const data = entry as Record<string, unknown>;
      const value = data[DIMENSION[breakdown]];
      rows.push({ breakdown, metric: metric.metricName, dimension: typeof value === "string" ? value.slice(0, 500) : "", data });
    }
  }
  return rows;
}

const dayOf = (date: Date) => date.toISOString().slice(0, 10);

export function createClarityConnector(http: Http = realHttp): Connector {
  const get = (breakdown: Breakdown, keys: Record<string, string>) =>
    requestJson(`${BASE}?numOfDays=1&dimension1=${DIMENSION[breakdown]}`, { headers: { Authorization: `Bearer ${keys.apiToken}`, "Content-Type": "application/json" } }, http, keys, "Clarity", 0 /* its 10 requests a day are all there is: never spend them on retries */);

  return {
    source: "clarity",

    async verify(keys): Promise<VerifyResult> {
      try {
        // One of the day's 10 requests: checking a key costs one.
        const body = await get("device", keys);
        if (!Array.isArray(body)) return { ok: false, error: "Clarity answered, but not with the data the app expects. Check the token was made under Settings, Data export." };
        return { ok: true, detail: "Clarity accepted the token." };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : "Clarity couldn't be reached." };
      }
    },

    async collect(context: CollectContext): Promise<SyncJob[]> {
      const { keys, now } = context;
      const day = dayOf(now);
      const rows = [...flatten("device", await get("device", keys)), ...flatten("url", await get("url", keys))];
      if (rows.length === 0 && Object.keys(context.cursor).length === 0) throw new ConnectorError("Clarity returned no data for the last 24 hours. Check the project has the tracking code installed and has had visits.", false);
      return [{ report: "insights", source: "clarity", reportType: "behavior", label: "behavior insights", csv: "", rows: rows.length, cursor: day, clarity: rows }];
    },
  };
}

export const clarityConnector = createClarityConnector();
