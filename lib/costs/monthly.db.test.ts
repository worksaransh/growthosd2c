// A month's bills against the database: who may save them, that an empty line removes the line (missing, never zero), that a shared invoice stores its
// total and share, that brands never see each other's bills, and that a change is written to the activity log in words.
import { beforeAll, describe, expect, it } from "vitest";
import { AccessError } from "@/lib/access/errors";
import { describeAudit } from "@/lib/access/audit-text";
import { db } from "@/lib/db";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { buildExport } from "@/lib/export/datasets";
import { buildExportContext } from "@/lib/export/context";
import { documentToXlsx } from "@/lib/export/xlsx";
import { monthlyCostsFor, saveMonthlyCosts, type MonthlyActor } from "./monthly";
import { plansFor, saveMonthlyPlans } from "./monthly-plan";

const actorOf = (tenant: Tenant, permissions: MonthlyActor["permissions"] = ["manage.costs"]): MonthlyActor => ({ id: tenant.userId, businessId: tenant.businessId, permissions });

describe("monthly bills", () => {
  let tenant: Tenant;
  let other: Tenant;
  beforeAll(async () => {
    tenant = await createTenant("monthly-a");
    other = await createTenant("monthly-b");
  });

  it("refuses anyone without the costs permission", async () => {
    await expect(saveMonthlyCosts(actorOf(tenant, ["view.profitability"]), { month: "2026-09", entries: [{ lineKey: "inward", amount: "100" }] })).rejects.toBeInstanceOf(AccessError);
  });

  it("saves lines, works a shared invoice out, and reads them back for that brand only", async () => {
    const result = await saveMonthlyCosts(actorOf(tenant), {
      month: "2026-09",
      entries: [
        { lineKey: "forward_freight", amount: "32,703.04", invoiceRef: "PRZ/06/27/003616" },
        { lineKey: "storage", invoiceTotal: "13500", sharePercent: "50" },
        { lineKey: "cod_refunds", amount: "-548.99" },
        { lineKey: "inward", amount: "" },
      ],
    });
    expect(result).toEqual({ saved: 3, removed: 0 });
    const stored = (await monthlyCostsFor(tenant.businessId, ["2026-09-01"])).get("2026-09-01");
    expect(stored?.get("forward_freight")).toMatchObject({ amount: 32703.04, invoiceRef: "PRZ/06/27/003616" });
    expect(stored?.get("storage")).toMatchObject({ amount: 6750, invoiceTotal: 13500, sharePercent: 50 });
    expect(stored?.get("cod_refunds")?.amount).toBe(-548.99);
    expect(stored?.has("inward")).toBe(false);
    expect((await monthlyCostsFor(other.businessId, ["2026-09-01"])).size).toBe(0);
  });

  it("removes a line when it is emptied, changes one that exists, and writes the change to the activity log", async () => {
    const result = await saveMonthlyCosts(actorOf(tenant), {
      month: "2026-09",
      entries: [
        { lineKey: "forward_freight", amount: "33000" },
        { lineKey: "cod_refunds", amount: "" },
      ],
    });
    expect(result.removed).toBe(1);
    const stored = (await monthlyCostsFor(tenant.businessId, ["2026-09-01"])).get("2026-09-01");
    expect(stored?.get("forward_freight")?.amount).toBe(33000);
    expect(stored?.has("cod_refunds")).toBe(false);
    const log = await db.auditLog.findFirst({ where: { businessId: tenant.businessId, action: "cost.monthly_set" }, orderBy: { createdAt: "desc" } });
    expect(log).not.toBeNull();
    expect(describeAudit({ action: log!.action, before: log!.beforeJson as never, after: log!.afterJson as never })).toBe("Changed 2 bill lines for 2026-09");
  });

  it("refuses a bad line or a line sent twice, and saves nothing", async () => {
    await expect(saveMonthlyCosts(actorOf(tenant), { month: "2026-10", entries: [{ lineKey: "inward", amount: "5" }, { lineKey: "nope", amount: "1" }] })).rejects.toBeInstanceOf(AccessError);
    await expect(saveMonthlyCosts(actorOf(tenant), { month: "2026-10", entries: [{ lineKey: "inward", amount: "5" }, { lineKey: "inward", amount: "6" }] })).rejects.toBeInstanceOf(AccessError);
    expect((await monthlyCostsFor(tenant.businessId, ["2026-10-01"])).size).toBe(0);
  });

  it("downloads as the workbook's layout: a column per month, the bills as Actual figures, missing lines left empty", async () => {
    await saveMonthlyCosts(actorOf(tenant), { month: "2026-09", entries: [{ lineKey: "forward_freight", amount: "39011" }, { lineKey: "gokwik_cod", amount: "1465.03" }] });
    const range = { from: "2026-09-01", to: "2026-09-30" };
    const context = await buildExportContext({ businessId: tenant.businessId, email: "t@example.com", permissions: ["view.profitability"] }, { name: "TEST monthly-a", timezone: "Asia/Kolkata" }, range);
    const document = await buildExport("monthly-pnl", context);
    expect(document.sheets[0].columns.map((column) => column.label)).toEqual(["Line item (₹/month)", "Sep-26", "Total", "% of revenue"]);
    const row = (label: string) => document.sheets[0].rows.find((entry) => entry.line === label);
    expect(row("Forward freight")?.m2026_09).toBe(39011);
    expect(row("Forward freight")?.total).toBe(39011);
    expect(row("COD handling charge")).toBeUndefined();
    expect(row("Total: Payment gateway (GoKwik)")?.m2026_09).toBe(1465.03);
    expect(Buffer.byteLength(Buffer.from(await documentToXlsx(document)))).toBeGreaterThan(1000);
  });

  it("keeps a monthly plan apart from the bills: saves it, clears a month, refuses without the permission, and logs it", async () => {
    await expect(saveMonthlyPlans(actorOf(tenant, ["view.profitability"]), [{ month: "2026-09", orders: "100", aov: "1000" }])).rejects.toBeInstanceOf(AccessError);
    const first = await saveMonthlyPlans(actorOf(tenant), [
      { month: "2026-09", orders: "3,602", aov: "1050", marketingPercent: "40" },
      { month: "2026-10", orders: "2807", aov: "1100" },
      { month: "2026-11", orders: "", aov: "" },
    ]);
    expect(first).toEqual({ saved: 2, removed: 0 });
    const plans = await plansFor(tenant.businessId, ["2026-09-01", "2026-10-01", "2026-11-01"]);
    expect(plans.get("2026-09-01")).toEqual({ orders: 3602, aov: 1050, marketingPercent: 40 });
    expect(plans.get("2026-10-01")).toEqual({ orders: 2807, aov: 1100, marketingPercent: null });
    expect(plans.has("2026-11-01")).toBe(false);
    expect((await plansFor(other.businessId, ["2026-09-01"])).size).toBe(0);

    const second = await saveMonthlyPlans(actorOf(tenant), [{ month: "2026-10", orders: "", aov: "" }]);
    expect(second.removed).toBe(1);
    expect((await plansFor(tenant.businessId, ["2026-10-01"])).size).toBe(0);
    const log = await db.auditLog.findFirst({ where: { businessId: tenant.businessId, action: "plan.monthly_set" }, orderBy: { createdAt: "desc" } });
    expect(describeAudit({ action: log!.action, before: log!.beforeJson as never, after: log!.afterJson as never })).toBe("Changed the plan for 1 month");
    // The plan never touches the bills.
    expect((await monthlyCostsFor(tenant.businessId, ["2026-09-01"])).get("2026-09-01")?.has("orders")).toBeFalsy();
  });
});
