// Scheduled reports: who may set one up, and sending the ones that are due. A report is built with the permissions its owner has at the moment it is sent
// (so a person whose role was cut back stops sending what they can no longer see), and goes only to people who still have an account in the same brand.
import type { CurrentUser } from "@/lib/access/current-user";
import { AccessError } from "@/lib/access/errors";
import { hasAccess, resolvePermissions, type PermissionKey } from "@/lib/access/permissions";
import { recordAudit } from "@/lib/audit";
import { getBusiness } from "@/lib/business";
import { formatRange, todayInTimezone } from "@/lib/date-range";
import { db } from "@/lib/db";
import { buildExportContext } from "@/lib/export/context";
import { documentToXlsx } from "@/lib/export/xlsx";
import { mailConfigured, smtpMailer, type Mailer } from "@/lib/mail/send";
import { buildReport } from "./build";
import { partsFor, reportById } from "./catalog";
import { hourIn, isDue, isFrequency, periodOf, slotOf, type Frequency } from "./schedule";

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "report";

/** The people of a brand who can be sent a report: active accounts with a role in it. */
export async function brandPeople(businessId: string): Promise<{ email: string; name: string | null }[]> {
  return db.user.findMany({
    where: { isActive: true, memberships: { some: { businessId, isActive: true } } },
    select: { email: true, name: true },
    orderBy: { email: "asc" },
  });
}

export async function listSchedules(businessId: string) {
  return db.reportSchedule.findMany({ where: { businessId }, orderBy: { createdAt: "desc" }, include: { owner: { select: { email: true, name: true } } } });
}

export async function createSchedule(actor: CurrentUser, raw: unknown): Promise<{ ok: true }> {
  if (!hasAccess(new Set(actor.permissions), "view.reports")) throw new AccessError(403, "Your role can't set up reports.");
  const r = (raw ?? {}) as Record<string, unknown>;
  const report = typeof r.reportId === "string" ? reportById(r.reportId) : undefined;
  if (!report) throw new AccessError(400, "Choose a report.");
  if (partsFor(report, new Set(actor.permissions)).included.length === 0) throw new AccessError(403, "Your role can't see anything in that report.");
  if (!isFrequency(r.frequency)) throw new AccessError(400, "Choose how often.");
  const hour = Number(r.sendHour);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) throw new AccessError(400, "Choose an hour of the day.");
  const emails = Array.isArray(r.recipients) ? [...new Set(r.recipients.filter((e): e is string => typeof e === "string").map((e) => e.trim().toLowerCase()))] : [];
  if (emails.length === 0) throw new AccessError(400, "Choose at least one person.");
  const people = new Set((await brandPeople(actor.businessId)).map((p) => p.email.toLowerCase()));
  if (emails.some((e) => !people.has(e))) throw new AccessError(400, "Reports can only go to people who have an account in this brand.");
  const business = await getBusiness(actor.businessId);
  const frequency: Frequency = r.frequency;
  await db.$transaction(async (tx) => {
    const created = await tx.reportSchedule.create({
      // Today's slot counts as handled, so setting one up never sends a report at once; use "Send now" for that.
      data: { businessId: actor.businessId, ownerId: actor.id, reportId: report.id, frequency, sendHour: hour, recipients: emails, lastSlot: slotOf(frequency, todayInTimezone(business.timezone)) },
    });
    await recordAudit(tx, { userId: actor.id, businessId: actor.businessId, action: "report.scheduled", entity: "report_schedule", entityId: created.id, before: {}, after: { report: report.id, frequency, hour, recipients: emails.length } });
  });
  return { ok: true };
}

async function ownLoad(actor: CurrentUser, id: string) {
  if (!hasAccess(new Set(actor.permissions), "view.reports")) throw new AccessError(403, "Your role can't set up reports.");
  const s = await db.reportSchedule.findFirst({ where: { id, businessId: actor.businessId } });
  if (!s) throw new AccessError(404, "That schedule isn't in this brand.");
  // Anyone who can manage the team may stop another person's; otherwise only the owner.
  if (s.ownerId !== actor.id && !hasAccess(new Set(actor.permissions), "admin.users")) throw new AccessError(403, "Only the person who set it up can change it.");
  return s;
}

export async function setScheduleActive(actor: CurrentUser, id: string, active: boolean): Promise<{ ok: true }> {
  const s = await ownLoad(actor, id);
  await db.reportSchedule.update({ where: { id: s.id }, data: { isActive: active } });
  return { ok: true };
}

export async function deleteSchedule(actor: CurrentUser, id: string): Promise<{ ok: true }> {
  const s = await ownLoad(actor, id);
  await db.$transaction(async (tx) => {
    await tx.reportSchedule.delete({ where: { id: s.id } });
    await recordAudit(tx, { userId: actor.id, businessId: actor.businessId, action: "report.schedule_deleted", entity: "report_schedule", entityId: s.id, before: { report: s.reportId }, after: {} });
  });
  return { ok: true };
}

export type SendResult = { status: "sent" | "failed" | "not_configured" | "skipped"; note: string };

/** Builds and emails one schedule's report for the slot of `today`. */
export async function sendSchedule(id: string, now: Date, mailer: Mailer = smtpMailer, configured: boolean = mailConfigured()): Promise<SendResult> {
  const s = await db.reportSchedule.findUnique({ where: { id }, include: { owner: { select: { id: true, email: true, isActive: true } } } });
  if (!s) return { status: "skipped", note: "The schedule no longer exists." };
  const finish = async (result: SendResult, handled: boolean): Promise<SendResult> => {
    await db.reportSchedule.update({ where: { id }, data: { lastStatus: result.status, lastNote: result.note.slice(0, 300), ...(result.status === "sent" ? { lastSentAt: now } : {}), ...(handled ? { lastSlot: slotOf(s.frequency as Frequency, todayInTimezone((await getBusiness(s.businessId)).timezone, now)) } : {}) } });
    return result;
  };
  if (!configured) return finish({ status: "not_configured", note: "Email isn't set up: add the SMTP settings to .env and restart the app." }, false);
  const report = reportById(s.reportId);
  if (!report || !s.owner.isActive) return finish({ status: "skipped", note: !report ? "That report no longer exists." : "The person who set it up has no active account." }, true);

  const roles = await db.userRole.findMany({ where: { userId: s.ownerId, businessId: s.businessId }, select: { role: { select: { name: true, permissions: true } } } });
  const permissions: Set<PermissionKey> = resolvePermissions(roles.map((x) => x.role.name), roles.map((x) => x.role));
  const included = partsFor(report, permissions).included;
  if (!hasAccess(permissions, "view.reports") || included.length === 0) return finish({ status: "skipped", note: "Its owner's role can no longer see this report." }, true);

  const people = new Set((await brandPeople(s.businessId)).map((p) => p.email.toLowerCase()));
  const to = s.recipients.filter((e) => people.has(e.toLowerCase()));
  if (to.length === 0) return finish({ status: "skipped", note: "None of the people chosen has an account in this brand any more." }, true);

  try {
    const business = await getBusiness(s.businessId);
    const frequency = s.frequency as Frequency;
    const range = periodOf(frequency, slotOf(frequency, todayInTimezone(business.timezone, now)));
    const context = await buildExportContext({ businessId: s.businessId, email: s.owner.email, permissions }, business, range, now);
    const built = await buildReport(report, context);
    const body = await documentToXlsx(built.document);
    const sample = context.sampleImports > 0;
    const fileName = `${sample ? "SAMPLE-" : ""}${slug(business.name)}-${report.id}-report-${range.from}_to_${range.to}.xlsx`;
    const notes = built.leftOut.length ? `\n${built.leftOut.length} sheet(s) were left out for the owner's role.` : "";
    await mailer({
      to,
      subject: `${sample ? "[SAMPLE DATA] " : ""}${business.name}: ${report.title}, ${formatRange(range)}`,
      text: `The ${report.title} report for ${business.name}, ${formatRange(range)}, is attached as an Excel workbook.${notes}\n\nIt was sent automatically by the D2C Growth app; each sheet says how far its data reaches.`,
      attachments: [{ filename: fileName, content: Buffer.from(body), contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }],
    });
    await recordAudit(db, { userId: s.ownerId, businessId: s.businessId, action: "report.emailed", entity: "report_schedule", entityId: s.id, before: {}, after: { report: report.id, recipients: to.length, from: range.from, to: range.to } });
    return finish({ status: "sent", note: `Sent to ${to.length} ${to.length === 1 ? "person" : "people"}.` }, true);
  } catch (error) {
    console.error("scheduled report failed", error);
    return finish({ status: "failed", note: "It could not be built or sent; check the email settings and try Send now." }, true);
  }
}

/** Sends every active schedule that is due. Called by the worker every few minutes. */
export async function sendDueSchedules(now: Date = new Date(), mailer: Mailer = smtpMailer, configured: boolean = mailConfigured()): Promise<number> {
  const schedules = await db.reportSchedule.findMany({ where: { isActive: true }, select: { id: true, businessId: true, frequency: true, sendHour: true, lastSlot: true } });
  let sent = 0;
  for (const s of schedules) {
    if (!isFrequency(s.frequency)) continue;
    const business = await getBusiness(s.businessId);
    if (!isDue({ frequency: s.frequency, sendHour: s.sendHour, lastSlot: s.lastSlot }, todayInTimezone(business.timezone, now), hourIn(now, business.timezone))) continue;
    if ((await sendSchedule(s.id, now, mailer, configured)).status === "sent") sent += 1;
  }
  return sent;
}

/** "Send now": the same email, for the slot that is current, on the owner's or a manager's request. */
export async function sendScheduleNow(actor: CurrentUser, id: string, mailer: Mailer = smtpMailer, configured: boolean = mailConfigured()): Promise<SendResult> {
  const s = await ownLoad(actor, id);
  return sendSchedule(s.id, new Date(), mailer, configured);
}
