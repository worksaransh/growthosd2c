// A Google Analytics sync end to end against the real database: save the key (checked first), read it, and see the rows replaced, not added, on a second read.
import { generateKeyPairSync } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { trafficSummary } from "@/lib/metrics/traffic";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { fakeHttp, type Reply } from "./fake-http";
import { createGa4Connector } from "./ga4";
import { runConnection, type RunDeps } from "./runner";
import { saveConnection, type ConnectionActor } from "./service";

process.env.AUTH_SECRET ||= "a-test-auth-secret-that-is-long-enough";

const NOW = new Date("2026-11-20T10:00:00Z");
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const keys = { serviceAccountJson: JSON.stringify({ client_email: "reader@proj.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString() }) };

let sessions = "100";
const { http } = fakeHttp((call): Reply => {
  if (call.url.startsWith("https://oauth2.googleapis.com/token")) return { body: { access_token: "tok" } };
  return { body: { rows: [{ dimensionValues: [{ value: "20261118" }, { value: "Organic Search" }], metricValues: [{ value: sessions }, { value: "80" }, { value: "60" }, { value: "2" }, { value: "900.50" }] }], rowCount: 1, metadata: { currencyCode: "INR" } } };
});
const connectors = { ga4: createGa4Connector(http, () => NOW.getTime()) };

describe("Google Analytics sync", () => {
  let t: Tenant;
  let owner: ConnectionActor;
  const deps: RunDeps = { connectors, now: () => NOW, allowLocal: false, advance: async () => undefined };

  beforeAll(async () => {
    t = await createTenant("ga4-sync");
    owner = { id: t.userId, businessId: t.businessId, permissions: ["admin.users"] } as ConnectionActor;
  });
  afterAll(async () => t?.dispose());

  it("saves the key only after Google accepts it, then reads traffic into the brand's own rows", async () => {
    await saveConnection(owner, { source: "ga4", account: "123456789", keys }, { connectors, allowLocal: false, now: () => NOW });
    const conn = await db.connection.findFirstOrThrow({ where: { businessId: t.businessId, source: "ga4" } });
    expect(await runConnection(conn.id, "manual", deps)).toBe("ok");
    expect(await trafficSummary(t.businessId, { from: "2026-11-01", to: "2026-11-30" })).toMatchObject({ sessions: 100, purchases: 2, revenue: 900.5, days: 1 });
    const run = await db.syncRun.findFirstOrThrow({ where: { connectionId: conn.id }, orderBy: { startedAt: "desc" } });
    expect(run).toMatchObject({ status: "ok", report: "traffic" });
  });

  it("replaces the same day on the next read instead of adding to it", async () => {
    sessions = "130";
    const conn = await db.connection.findFirstOrThrow({ where: { businessId: t.businessId, source: "ga4" } });
    expect(await runConnection(conn.id, "manual", deps)).toBe("ok");
    expect((await trafficSummary(t.businessId, { from: "2026-11-01", to: "2026-11-30" }))?.sessions).toBe(130);
  });
});
