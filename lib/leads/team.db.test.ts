import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { windowOf } from "@/lib/metrics/period";
import { assignLeads, autoAssign, callers, teamReport } from "./team";
import { leadBoard, logCall } from "./leads";

let t: Tenant;
let rep1: string;
let rep2: string;
const now = new Date();
const actor = (id: string, permissions: string[]) => ({ id, businessId: t.businessId, brands: [], email: "x@y.z", name: "N", roles: [], permissions, mustChangePassword: false, twoStepEnabled: false }) as never;
const w = () => windowOf({ from: new Date(now.getTime() - 5 * 86_400_000).toISOString().slice(0, 10), to: now.toISOString().slice(0, 10) }, "Asia/Kolkata");

beforeAll(async () => {
  t = await createTenant("team");
  const role = await db.role.create({ data: { name: "Caller", businessId: t.businessId, permissions: ["work.leads"] } });
  const mk = async (n: string) => {
    const u = await db.user.create({ data: { businessId: t.businessId, email: `${n}-${Date.now()}@d2c.local`, name: n, passwordHash: "x", isActive: true, memberships: { create: { businessId: t.businessId } } } });
    await db.userRole.create({ data: { userId: u.id, businessId: t.businessId, roleId: role.id } });
    return u.id;
  };
  rep1 = await mk("Asha"); rep2 = await mk("Ravi");
  for (let i = 1; i <= 6; i++) {
    await db.abandonedCart.create({ data: { businessId: t.businessId, gokwikId: `g${i}`, createdAt: new Date(now.getTime() - i * 3_600_000), amount: i * 100, phoneKey: `k${i}`, product: "Pen", dropStage: "payment" } as never });
    await db.cartLead.create({ data: { businessId: t.businessId, buyerKey: `k${i}`, name: `Lead ${i}`, phone: `99999000${i}0` } });
  }
});
afterAll(async () => { await t.dispose(); await db.$disconnect(); });

describe("call list for a team", () => {
  it("lists only people who can work the call list", async () => {
    expect((await callers(t.businessId)).map((c) => c.name).sort()).toEqual(["Asha", "Ravi"]);
  });
  it("hands out leads by turn, biggest cart first, and only a manager may", async () => {
    await expect(autoAssign(actor(rep1, ["work.leads"]), { userIds: [rep1], days: 30 })).rejects.toThrow(/manage the team/);
    const res = await autoAssign(actor(t.userId, ["admin.users"]), { userIds: [rep1, rep2], days: 30 });
    expect(res.count).toBe(6);
    const mine = await leadBoard(t.businessId, w(), "todo", now, 50, { owner: rep1 });
    expect(mine.rows.map((r) => r.value)).toEqual([600, 400, 200]); // 1st, 3rd, 5th biggest
    expect((await leadBoard(t.businessId, w(), "todo", now, 50, { owner: "unassigned" })).rows).toHaveLength(0);
    expect((await autoAssign(actor(t.userId, ["admin.users"]), { userIds: [rep1, rep2], days: 30 })).count).toBe(0); // nothing left to hand out
  });
  it("tags value tiers and filters by them", async () => {
    const all = await leadBoard(t.businessId, w(), "todo", now, 50);
    expect(all.rows.find((r) => r.value === 600)!.tier).toBe("high");
    expect(all.rows.find((r) => r.value === 100)!.tier).toBe("low");
    expect((await leadBoard(t.businessId, w(), "todo", now, 50, { tier: "high" })).rows.every((r) => r.tier === "high")).toBe(true);
  });
  it("keeps an assignment when someone else logs a call, and rejects a stranger as assignee", async () => {
    const lead = (await db.cartLead.findFirst({ where: { businessId: t.businessId, assignedToId: rep1 } }))!;
    await logCall(actor(rep2, ["work.leads"]), { leadId: lead.id, status: "no_answer" });
    expect((await db.cartLead.findUnique({ where: { id: lead.id } }))!.assignedToId).toBe(rep1);
    await expect(assignLeads(actor(t.userId, ["admin.users"]), { leadIds: [lead.id], userId: "nobody" })).rejects.toThrow(/can't work/);
  });
  it("reports calls by caller and by hour", async () => {
    const lead = (await db.cartLead.findFirst({ where: { businessId: t.businessId, assignedToId: rep2 } }))!;
    await logCall(actor(rep2, ["work.leads"]), { leadId: lead.id, status: "interested" });
    const r = await teamReport(t.businessId, 30, new Date());
    expect(r.total.calls).toBe(2);
    expect(r.total.connected).toBe(1);
    expect(r.byCaller.find((c) => c.name === "Ravi")).toMatchObject({ calls: 2, connected: 1, interested: 1 });
    expect(r.byCaller.find((c) => c.name === "Asha")).toMatchObject({ calls: 0, assigned: 3 });
  });
});
