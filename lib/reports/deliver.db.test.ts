import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createTenant, type Tenant } from "@/tests/db/harness";
import { createSchedule, deleteSchedule, sendDueSchedules, sendScheduleNow } from "./deliver";
import { REPORTS, partsFor } from "./catalog";
import type { Mail } from "@/lib/mail/send";

let t: Tenant;
let other: Tenant;
const PERMS = ["view.reports", "view.revenue", "view.orders"] as const;
const actor = (permissions: string[] = [...PERMS]) => ({ id: t.userId, businessId: t.businessId, brands: [], email: "x@y.z", name: "Owner", roles: ["Rep"], permissions, mustChangePassword: false, twoStepEnabled: false }) as never;
const report = REPORTS.find((r) => partsFor(r, new Set(PERMS)).included.length > 0)!;

beforeAll(async () => {
  t = await createTenant("sched-a");
  other = await createTenant("sched-b");
  const role = await db.role.create({ data: { name: "Rep", businessId: t.businessId, permissions: [...PERMS] } });
  await db.userRole.create({ data: { userId: t.userId, businessId: t.businessId, roleId: role.id } });
});
afterAll(async () => { await t.dispose(); await other.dispose(); await db.$disconnect(); });

describe("scheduled reports", () => {
  it("only goes to people of the brand, and needs a report, a rhythm and a person", async () => {
    const me = (await db.user.findUnique({ where: { id: t.userId } }))!;
    const stranger = (await db.user.findUnique({ where: { id: other.userId } }))!;
    await expect(createSchedule(actor(), { reportId: report.id, frequency: "weekly", sendHour: 8, recipients: [stranger.email] })).rejects.toThrow(/account in this brand/);
    await expect(createSchedule(actor(), { reportId: "nope", frequency: "weekly", sendHour: 8, recipients: [me.email] })).rejects.toThrow(/Choose a report/);
    await expect(createSchedule(actor(), { reportId: report.id, frequency: "yearly", sendHour: 8, recipients: [me.email] })).rejects.toThrow(/how often/);
    await expect(createSchedule(actor(), { reportId: report.id, frequency: "daily", sendHour: 8, recipients: [] })).rejects.toThrow(/at least one/);
    await expect(createSchedule(actor(["view.revenue"]), { reportId: report.id, frequency: "daily", sendHour: 8, recipients: [me.email] })).rejects.toThrow(/can't set up/);
  });

  it("emails the workbook when asked, notes it, and does not email when not configured", async () => {
    const me = (await db.user.findUnique({ where: { id: t.userId } }))!;
    await createSchedule(actor(), { reportId: report.id, frequency: "daily", sendHour: 8, recipients: [me.email] });
    const s = (await db.reportSchedule.findFirst({ where: { businessId: t.businessId } }))!;
    const sent: Mail[] = [];
    const mailer = async (m: Mail) => { sent.push(m); };

    expect((await sendScheduleNow(actor(), s.id, mailer, false)).status).toBe("not_configured");
    expect(sent).toHaveLength(0);

    const result = await sendScheduleNow(actor(), s.id, mailer, true);
    expect(result.status).toBe("sent");
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toEqual([me.email]);
    expect(sent[0].attachments?.[0].filename).toMatch(/\.xlsx$/);
    expect(sent[0].attachments?.[0].content.length).toBeGreaterThan(1000);
    expect((await db.auditLog.findFirst({ where: { businessId: t.businessId, action: "report.emailed" } }))).not.toBeNull();
  });

  it("sends a due schedule once per slot and skips it when its owner's role no longer allows it", async () => {
    const s = (await db.reportSchedule.findFirst({ where: { businessId: t.businessId } }))!;
    await db.reportSchedule.update({ where: { id: s.id }, data: { lastSlot: "2000-01-01", sendHour: 0 } });
    const sent: Mail[] = [];
    const mailer = async (m: Mail) => { sent.push(m); };
    expect(await sendDueSchedules(new Date(), mailer, true)).toBeGreaterThanOrEqual(1);
    const after = sent.length;
    await sendDueSchedules(new Date(), mailer, true);
    expect(sent.length).toBe(after); // same slot, not again

    await db.userRole.deleteMany({ where: { userId: t.userId } });
    await db.reportSchedule.update({ where: { id: s.id }, data: { lastSlot: "2000-01-01" } });
    await sendDueSchedules(new Date(), mailer, true);
    expect(sent.length).toBe(after);
    expect((await db.reportSchedule.findUnique({ where: { id: s.id } }))!.lastStatus).toBe("skipped");
  });

  it("lets only the owner delete", async () => {
    const s = (await db.reportSchedule.findFirst({ where: { businessId: t.businessId } }))!;
    await expect(deleteSchedule({ ...(actor() as object), id: "someone-else", permissions: [...PERMS] } as never, s.id)).rejects.toThrow(/Only the person/);
    await deleteSchedule(actor(), s.id);
    expect(await db.reportSchedule.count({ where: { businessId: t.businessId } })).toBe(0);
  });
});
