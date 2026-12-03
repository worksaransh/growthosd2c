// A Clarity sync end to end against the real database: saved after the token is accepted, replaced (not added) when the same day is read again, and
// each brand's rows kept apart.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { clarityPageSignals, clarityTrafficByDay } from "@/lib/metrics/clarity";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { createClarityConnector } from "./clarity";
import { fakeHttp, type Call, type Reply } from "./fake-http";
import { runConnection, type RunDeps } from "./runner";
import { saveConnection, type ConnectionActor } from "./service";

process.env.AUTH_SECRET ||= "a-test-auth-secret-that-is-long-enough";

const NOW = new Date("2026-11-20T10:00:00Z");
let sessions = "100";
const answer = (call: Call): Reply =>
  call.url.includes("dimension1=URL")
    ? { body: [{ metricName: "RageClickCount", information: [{ sessionsCount: "7", URL: "https://shop.example/cart" }, { sessionsCount: "3", URL: "https://shop.example/" }] }] }
    : { body: [{ metricName: "Traffic", information: [{ totalSessionCount: sessions, totalBotSessionCount: "10", Device: "PC" }, { totalSessionCount: "50", totalBotSessionCount: "5", Device: "Mobile" }] }] };
const connectors = { clarity: createClarityConnector(fakeHttp(answer).http) };
const range = { from: "2026-11-01", to: "2026-11-30" };

describe("Clarity sync", () => {
  let a: Tenant;
  let b: Tenant;
  let owner: ConnectionActor;
  const deps: RunDeps = { connectors, now: () => NOW, allowLocal: false, advance: async () => undefined };

  beforeAll(async () => {
    a = await createTenant("clarity-a");
    b = await createTenant("clarity-b");
    owner = { id: a.userId, businessId: a.businessId, permissions: ["admin.users"] } as ConnectionActor;
  });
  afterAll(async () => {
    await a?.dispose();
    await b?.dispose();
  });

  it("saves the token once Clarity accepts it, then keeps the day's traffic and page signals", async () => {
    await saveConnection(owner, { source: "clarity", account: "proj1", keys: { apiToken: "clarity-token-abcdef" } }, { connectors, allowLocal: false, now: () => NOW });
    const conn = await db.connection.findFirstOrThrow({ where: { businessId: a.businessId, source: "clarity" } });
    expect(await runConnection(conn.id, "manual", deps)).toBe("ok");
    expect(await clarityTrafficByDay(a.businessId, range)).toEqual([{ day: "2026-11-20", sessions: 150, botSessions: 15 }]);
    const { pages, found } = await clarityPageSignals(a.businessId, range, ["RageClickCount", "DeadClickCount"]);
    expect(found).toEqual(["RageClickCount"]);
    expect(pages[0]).toEqual({ url: "https://shop.example/cart", counts: { RageClickCount: 7 } });
  });

  it("replaces the same day when it is read again", async () => {
    sessions = "300";
    const conn = await db.connection.findFirstOrThrow({ where: { businessId: a.businessId, source: "clarity" } });
    expect(await runConnection(conn.id, "manual", deps)).toBe("ok");
    expect((await clarityTrafficByDay(a.businessId, range))[0].sessions).toBe(350);
    expect(await db.clarityInsight.count({ where: { businessId: a.businessId, breakdown: "device" } })).toBe(2);
  });

  it("shows another brand nothing of it", async () => {
    expect(await clarityTrafficByDay(b.businessId, range)).toEqual([]);
  });
});
