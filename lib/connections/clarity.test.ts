import { describe, expect, it } from "vitest";
import { createClarityConnector, flatten } from "./clarity";
import { fakeHttp, type Call, type Reply } from "./fake-http";
import type { CollectContext } from "./types";

const keys = { apiToken: "clarity-token-abcdef" };
const NOW = new Date("2026-11-20T10:00:00Z");
const context = (over: Partial<CollectContext> = {}): CollectContext => ({ keys, account: "proj1", cursor: {}, now: NOW, latestOrderAt: null, allowLocal: false, ...over });

const traffic = [{ metricName: "Traffic", information: [{ totalSessionCount: "9554", totalBotSessionCount: "8369", distantUserCount: "189733", PagesPerSessionPercentage: 1.0931, Device: "PC" }] }];
const pages = [{ metricName: "RageClickCount", information: [{ sessionsCount: "12", URL: "https://shop.example/cart" }] }];
const answer = (call: Call): Reply => ({ body: call.url.includes("dimension1=URL") ? pages : traffic });

describe("flatten", () => {
  it("makes one row per metric and breakdown value, keeping the row as received", () => {
    expect(flatten("device", traffic)).toEqual([{ breakdown: "device", metric: "Traffic", dimension: "PC", data: traffic[0].information[0] }]);
  });
  it("skips anything that isn't the documented shape instead of guessing", () => {
    expect(flatten("url", { error: "x" })).toEqual([]);
    expect(flatten("url", [{ metricName: 5 }, { metricName: "A", information: "no" }, { metricName: "B", information: [null, [], { URL: "u" }] }])).toHaveLength(1);
  });
});

describe("collect", () => {
  it("asks for the last 24 hours by device and by page with the token as a Bearer, and dates the rows by the day of the read", async () => {
    const { http, calls } = fakeHttp(answer);
    const [job] = await createClarityConnector(http).collect(context());
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toBe("https://www.clarity.ms/export-data/api/v1/project-live-insights?numOfDays=1&dimension1=Device");
    expect(calls[1].url).toContain("dimension1=URL");
    expect(calls[0].headers.authorization).toBe("Bearer clarity-token-abcdef");
    expect(job).toMatchObject({ report: "insights", source: "clarity", rows: 2, cursor: "2026-11-20" });
    expect(job.clarity?.map((r) => r.breakdown)).toEqual(["device", "url"]);
  });

  it("says plainly when Clarity returns nothing on the first read", async () => {
    const { http } = fakeHttp(() => ({ body: [] }));
    await expect(createClarityConnector(http).collect(context())).rejects.toThrow(/no data/i);
  });

  it("flags a refused token as needing attention, and a spent daily limit as an error without a key in it", async () => {
    await expect(createClarityConnector(fakeHttp(() => ({ status: 401, body: {} })).http).collect(context())).rejects.toMatchObject({ needsAttention: true });
    const limited = fakeHttp(() => ({ status: 429, body: {} }));
    const error = await createClarityConnector(limited.http).collect(context()).catch((e: Error) => e);
    expect(String((error as Error).message)).not.toContain("clarity-token-abcdef");
  });
});

describe("verify", () => {
  it("accepts a token that gets an answer", async () => {
    expect(await createClarityConnector(fakeHttp(answer).http).verify(keys, "proj1", { allowLocal: false })).toEqual({ ok: true, detail: "Clarity accepted the token." });
  });
  it("rejects an answer that is not the expected data", async () => {
    expect((await createClarityConnector(fakeHttp(() => ({ body: { message: "hi" } })).http).verify(keys, "proj1", { allowLocal: false })).ok).toBe(false);
  });
});
