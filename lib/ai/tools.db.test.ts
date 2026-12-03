// The assistant's new tools against the real database: they read only the asking brand's saved traffic and behavior rows.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PermissionKey } from "@/lib/access/permissions";
import { db } from "@/lib/db";
import { saveClarity } from "@/lib/clarity/store";
import { cleanTraffic, saveTraffic } from "@/lib/traffic/store";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { runTool, type AiScope } from "./tools";

let a: Tenant, b: Tenant;
const scope = (t: Tenant): AiScope => ({ businessId: t.businessId, timeZone: "Asia/Kolkata", permissions: new Set<PermissionKey>(["view.marketing", "view.customers"]) });
const range = { from: "2026-11-01", to: "2026-11-30" };

beforeAll(async () => {
  a = await createTenant("ai-tools-a");
  b = await createTenant("ai-tools-b");
  await saveTraffic(db, a.businessId, cleanTraffic([{ day: "2026-11-02", channel: "Direct", sessions: "40", users: "30", engaged: "20", purchases: "2", revenue: "800" }]));
  await saveTraffic(db, b.businessId, cleanTraffic([{ day: "2026-11-02", channel: "Direct", sessions: "999", users: "9", engaged: "9", purchases: "9", revenue: "9999" }]));
  await saveClarity(db, a.businessId, "2026-11-02", [
    { breakdown: "device", metric: "Traffic", dimension: "PC", data: { totalSessionCount: "70", totalBotSessionCount: "5" } },
    { breakdown: "url", metric: "RageClickCount", dimension: "https://shop.example/cart", data: { sessionsCount: "4" } },
  ]);
});
afterAll(async () => {
  await a.dispose();
  await b.dispose();
});

describe("assistant tools: traffic, behavior, customers", () => {
  it("website_traffic returns this brand's totals and channels only", async () => {
    const out = (await runTool(scope(a), "website_traffic", range)) as { totals: { sessions: number }; byChannel: { channel: string }[] };
    expect(out.totals.sessions).toBe(40);
    expect(out.byChannel.map((c) => c.channel)).toEqual(["Direct"]);
  });
  it("website_traffic is null for a brand with nothing saved for the dates", async () => {
    expect(await runTool(scope(a), "website_traffic", { from: "2026-01-01", to: "2026-01-31" })).toBeNull();
  });
  it("site_behavior returns sessions by day and the page with friction", async () => {
    const out = (await runTool(scope(a), "site_behavior", range)) as { sessionsByDay: { sessions: number }[]; friction: { url: string }[] };
    expect(out.sessionsByDay[0].sessions).toBe(70);
    expect(out.friction[0].url).toBe("https://shop.example/cart");
  });
  it("site_behavior shows another brand nothing", async () => {
    const out = (await runTool(scope(b), "site_behavior", range)) as { sessionsByDay: unknown[]; friction: unknown[] };
    expect(out).toEqual({ sessionsByDay: [], friction: [] });
  });
  it("customer_summary runs for a brand with no orders without failing", async () => {
    expect(await runTool(scope(a), "customer_summary", range)).toMatchObject({ customers: 0, newCustomers: 0 });
  });
});
