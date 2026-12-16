import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { trafficByChannel, trafficSummary } from "@/lib/metrics/traffic";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { cleanTraffic, saveTraffic } from "./store";

let a: Tenant, b: Tenant;
beforeAll(async () => {
  a = await createTenant("traffic-a");
  b = await createTenant("traffic-b");
});
afterAll(async () => {
  await a.dispose();
  await b.dispose();
});

const raw = (day: string, channel: string, sessions: string, revenue = "0") => ({ day, channel, sessions, users: sessions, engaged: "1", purchases: "1", revenue });

describe("cleanTraffic", () => {
  it("turns blanks into 0, drops rows without a valid day and adds up a repeated day and channel", () => {
    const rows = cleanTraffic([raw("2026-11-01", "Direct", "10", "100.555"), raw("2026-11-01", "Direct", "5", "50"), raw("20261101", "Direct", "9"), raw("2026-11-02", "", "")]);
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.channel === "Direct")).toMatchObject({ sessions: 15, revenue: 150.56 });
    expect(rows.find((r) => r.channel === "(not set)")).toMatchObject({ sessions: 0 });
  });
});

describe("saveTraffic", () => {
  const range = { from: "2026-11-01", to: "2026-11-30" };

  it("replaces the days it covers, so reading them again never counts twice", async () => {
    await saveTraffic(db, a.businessId, cleanTraffic([raw("2026-11-01", "Direct", "10", "100"), raw("2026-11-02", "Direct", "20", "200")]));
    await saveTraffic(db, a.businessId, cleanTraffic([raw("2026-11-02", "Direct", "25", "250"), raw("2026-11-03", "Organic Search", "5", "50")]));
    const summary = await trafficSummary(a.businessId, range);
    expect(summary).toMatchObject({ sessions: 10 + 25 + 5, revenue: 100 + 250 + 50, days: 3, latestDay: "2026-11-03" });
    const channels = await trafficByChannel(a.businessId, range);
    expect(channels.map((c) => [c.channel, c.sessions])).toEqual([["Direct", 35], ["Organic Search", 5]]);
  });

  it("keeps one brand's traffic out of another's figures", async () => {
    await saveTraffic(db, b.businessId, cleanTraffic([raw("2026-11-02", "Direct", "999", "9999")]));
    expect((await trafficSummary(a.businessId, range))?.sessions).toBe(40);
    expect((await trafficSummary(b.businessId, range))?.sessions).toBe(999);
  });

  it("reports nothing for a period with no rows", async () => {
    expect(await trafficSummary(a.businessId, { from: "2026-01-01", to: "2026-01-31" })).toBeNull();
  });
});
