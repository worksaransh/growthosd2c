import { describe, expect, it } from "vitest";
import type { PermissionKey } from "@/lib/access/permissions";
import { runTool, toolsFor } from "./tools";

const scope = (keys: PermissionKey[]) => ({ businessId: "b", timeZone: "Asia/Kolkata", permissions: new Set(keys) });

describe("assistant tools", () => {
  it("offers only the tools a role may use", () => {
    expect(toolsFor(new Set<PermissionKey>())).toHaveLength(0);
    expect(toolsFor(new Set<PermissionKey>(["view.marketing"])).map((t) => t.name)).toEqual(["ad_performance", "order_sources", "abandoned_carts", "website_traffic", "site_behavior"]);
    expect(toolsFor(new Set<PermissionKey>(["view.customers"])).map((t) => t.name)).toEqual(["customer_summary"]);
  });
  it("refuses a tool the role can't use, without running it", async () => {
    expect(await runTool(scope(["view.marketing"]), "sales_summary", { from: "2026-10-01", to: "2026-10-31" })).toEqual({ error: "That tool isn't available to this person." });
  });
  it("keeps website traffic and customers away from a role that can't see them", async () => {
    const denied = { error: "That tool isn't available to this person." };
    expect(await runTool(scope(["view.revenue"]), "website_traffic", { from: "2026-10-01", to: "2026-10-31" })).toEqual(denied);
    expect(await runTool(scope(["view.revenue"]), "customer_summary", { from: "2026-10-01", to: "2026-10-31" })).toEqual(denied);
  });
  it("refuses bad dates", async () => {
    const out = (await runTool(scope(["view.revenue"]), "sales_summary", { from: "last month", to: "2026-10-31" })) as { error: string };
    expect(out.error).toMatch(/valid dates/);
  });
});
