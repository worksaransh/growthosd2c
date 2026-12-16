import { generateKeyPairSync, createVerify } from "node:crypto";
import { parse } from "csv-parse/sync";
import { describe, expect, it } from "vitest";
import { fakeHttp, type Call, type Reply } from "./fake-http";
import { createGa4Connector, parseServiceAccount, signedAssertion, trafficCsv, TRAFFIC_HEADERS } from "./ga4";
import { ConnectorError, type CollectContext } from "./types";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const keys = { serviceAccountJson: JSON.stringify({ client_email: "reader@proj.iam.gserviceaccount.com", private_key: pem }) };
const NOW = new Date("2026-11-20T10:00:00Z");

const context = (over: Partial<CollectContext> = {}): CollectContext => ({ keys, account: "123456789", cursor: {}, now: NOW, latestOrderAt: null, allowLocal: false, ...over });
const read = (csv: string) => parse(csv, { columns: true, skip_empty_lines: true }) as Record<string, string>[];

function answer(report: (call: Call) => Reply) {
  return (call: Call): Reply => (call.url.startsWith("https://oauth2.googleapis.com/token") ? { body: { access_token: "tok" } } : report(call));
}
const ok = (rows: string[][], currency = "INR", rowCount = rows.length): Reply => ({
  body: { rows: rows.map((r) => ({ dimensionValues: [{ value: r[0] }, { value: r[1] }], metricValues: r.slice(2).map((value) => ({ value })) })), rowCount, metadata: { currencyCode: currency } },
});

describe("service account key", () => {
  it("is refused when it isn't the JSON file or lacks its private key", () => {
    expect(() => parseServiceAccount("not json")).toThrow(ConnectorError);
    expect(() => parseServiceAccount(JSON.stringify({ client_email: "a@b" }))).toThrow(/missing/);
  });
  it("signs the request so Google can verify it with the public key", () => {
    const jwt = signedAssertion({ client_email: "reader@proj", private_key: pem }, 1_000_000);
    const [head, claims, sig] = jwt.split(".");
    expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toMatchObject({ iss: "reader@proj", scope: "https://www.googleapis.com/auth/analytics.readonly", exp: 1_003_600 });
    expect(createVerify("RSA-SHA256").update(`${head}.${claims}`).verify(publicKey, Buffer.from(sig, "base64url"))).toBe(true);
  });
});

describe("trafficCsv", () => {
  it("writes one row per day and channel in a fixed column order", () => {
    const { csv, rows } = trafficCsv([{ day: "2026-11-12", channel: "Paid Social", sessions: "100", users: "80", engaged: "60", purchases: "3", revenue: "4500.5", currency: "INR" }]);
    expect(rows).toBe(1);
    expect(Object.keys(read(csv)[0])).toEqual([...TRAFFIC_HEADERS]);
    expect(read(csv)[0]).toMatchObject({ Day: "2026-11-12", Channel: "Paid Social", Sessions: "100", "Purchase revenue": "4500.5" });
  });
});

describe("collect", () => {
  it("reads 90 days the first time, turns 20261112 into a date, and never sends the key", async () => {
    const { http, calls } = fakeHttp(answer(() => ok([["20261112", "Organic Search", "50", "40", "30", "2", "1200"]])));
    const [job] = await createGa4Connector(http, () => NOW.getTime()).collect(context());
    expect(job).toMatchObject({ report: "traffic", source: "ga4", reportType: "web_traffic", rows: 1, cursor: "2026-11-20" });
    expect(read(job.csv)[0]).toMatchObject({ Day: "2026-11-12", Channel: "Organic Search", Sessions: "50", Currency: "INR" });
    const report = calls.find((c) => c.url.includes(":runReport"))!;
    expect(report.url).toContain("/properties/123456789:runReport");
    expect((report.body as { dateRanges: { startDate: string }[] }).dateRanges[0].startDate).toBe("2026-08-22");
    expect(report.headers.authorization).toBe("Bearer tok");
    expect(JSON.stringify(calls)).not.toContain("BEGIN PRIVATE KEY");
  });

  it("re-reads the last three days after the cursor", async () => {
    const { http, calls } = fakeHttp(answer(() => ok([])));
    const [job] = await createGa4Connector(http, () => NOW.getTime()).collect(context({ cursor: { traffic: "2026-11-15" } }));
    expect(job.rows).toBe(0);
    expect(((calls.find((c) => c.url.includes(":runReport"))!.body) as { dateRanges: { startDate: string }[] }).dateRanges[0].startDate).toBe("2026-11-12");
  });

  it("refuses a property that reports in another currency", async () => {
    const { http } = fakeHttp(answer(() => ok([["20261112", "Direct", "1", "1", "1", "0", "0"]], "USD")));
    await expect(createGa4Connector(http, () => NOW.getTime()).collect(context())).rejects.toThrow(/USD/);
  });

  it("flags a refused key as needing attention", async () => {
    const { http } = fakeHttp(answer(() => ({ status: 403, body: { error: { message: "no access" } } })));
    await expect(createGa4Connector(http, () => NOW.getTime()).collect(context())).rejects.toMatchObject({ needsAttention: true });
  });
});

describe("verify", () => {
  it("says what it connected to", async () => {
    const { http } = fakeHttp(answer(() => ok([])));
    expect(await createGa4Connector(http, () => NOW.getTime()).verify(keys, "123456789", { allowLocal: false })).toEqual({ ok: true, detail: "Connected to Google Analytics property 123456789 (INR)." });
  });
  it("says so when the service account was not added to the property", async () => {
    const { http } = fakeHttp(answer(() => ({ status: 403, body: {} })));
    const out = await createGa4Connector(http, () => NOW.getTime()).verify(keys, "123456789", { allowLocal: false });
    expect(out.ok).toBe(false);
  });
});
