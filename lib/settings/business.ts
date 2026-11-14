// Changing the business's own settings: its name, the time zone that decides where one day ends and the next begins, and the month the
// financial year starts. Only people who manage accounts may; every change is validated again here and written to the audit log.
import { AccessError } from "@/lib/access/errors";
import type { CurrentUser } from "@/lib/access/current-user";
import { recordAudit } from "@/lib/audit";
import { db } from "@/lib/db";
import { checkBusinessInput, MONTH_NAMES, type BusinessInput } from "./business-rules";

export type SettingsActor = Pick<CurrentUser, "id" | "businessId" | "permissions">;

export type BusinessSettings = { name: string; currency: string; timezone: string; financialYearStart: number };

export async function readBusinessSettings(businessId: string): Promise<BusinessSettings> {
  const row = await db.business.findUniqueOrThrow({ where: { id: businessId }, select: { name: true, currency: true, timezone: true, financialYearStart: true } });
  return row;
}

export async function updateBusiness(actor: SettingsActor, input: BusinessInput): Promise<{ changed: boolean }> {
  if (!actor.permissions.includes("admin.users")) throw new AccessError(403, "Your role can't change the business's settings. Ask an Owner or an Admin.");
  const checked = checkBusinessInput(input);
  if (!checked.ok) throw new AccessError(400, checked.error);
  const next = checked.value;

  return db.$transaction(async (tx) => {
    const current = await tx.business.findUniqueOrThrow({ where: { id: actor.businessId }, select: { name: true, timezone: true, financialYearStart: true } });
    const changed = current.name !== next.name || current.timezone !== next.timezone || current.financialYearStart !== next.financialYearStart;
    if (!changed) return { changed: false };
    await tx.business.update({ where: { id: actor.businessId }, data: next });
    const describe = (value: { name: string; timezone: string; financialYearStart: number }) => ({ name: value.name, timezone: value.timezone, financialYearStart: MONTH_NAMES[value.financialYearStart - 1] });
    await recordAudit(tx, { userId: actor.id, businessId: actor.businessId, action: "business.settings_changed", entity: "business", entityId: actor.businessId, before: describe(current), after: describe(next) });
    return { changed: true };
  });
}
