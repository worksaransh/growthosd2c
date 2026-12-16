"use server";

import { revalidatePath } from "next/cache";
import { addExistingMember, changeRoles, createAccount, resetPassword, resetTwoStep, setActive, setTwoStepRequired, unlockAccount } from "@/lib/access/accounts";
import { rememberBrand } from "@/lib/access/brand-cookie";
import { createBrand } from "@/lib/access/brands";
import { removeConnection, requestSync, requestSyncAll, saveConnection, setSchedule, testConnection } from "@/lib/connections/service";
import type { CurrentUser } from "@/lib/access/current-user";
import { AccessError } from "@/lib/access/errors";
import { createRole, deleteRole, updateRole } from "@/lib/access/roles";
import { createTeam } from "@/lib/access/team";
import { clearEvents, createEndpoints, deleteEndpoint, rotateEndpoint, setEndpointActive, type NewAddress } from "@/lib/webhooks/service";
import { updateBusiness } from "@/lib/settings/business";
import { MAX_TEAM_BATCH, type TeamPerson } from "@/lib/access/team-batch";
import type { ActionResult, CreatedAccount, TeamResult } from "@/lib/access/types";
import { requireUser } from "@/lib/session";

// Server Actions are reachable by anyone who can send the request, so every one signs the caller in
// again and the services behind them check what that person may do. Nothing here trusts the screen.

const text = (value: unknown): string => (typeof value === "string" ? value : "");
const textList = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);

async function run<T>(work: (actor: CurrentUser) => Promise<T>): Promise<ActionResult<T>> {
  const actor = await requireUser();
  try {
    const data = await work(actor);
    revalidatePath("/settings", "layout");
    return { ok: true, data };
  } catch (error) {
    if (error instanceof AccessError) return { ok: false, error: error.message };
    console.error(error);
    return { ok: false, error: "Something went wrong on our side. Please try again." };
  }
}

export async function createAccountAction(input: { email: unknown; name: unknown; roles: unknown }): Promise<ActionResult<CreatedAccount>> {
  return run((actor) => createAccount(actor, { email: text(input?.email), name: text(input?.name), roles: textList(input?.roles) }));
}

const field = (value: unknown, key: string): unknown => (value !== null && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined);

/** Gives a person who already has an account (made for another brand) access to this brand. */
export async function addExistingMemberAction(input: { email: unknown; roles: unknown }): Promise<ActionResult<{ id: string; email: string }>> {
  return run((actor) => addExistingMember(actor, { email: text(input?.email), roles: textList(input?.roles) }));
}

/** A new, empty brand. The person who adds it is its Owner and lands in it. */
export async function createBrandAction(input: { name: unknown; timezone: unknown; financialYearStart: unknown }): Promise<ActionResult<{ id: string; name: string }>> {
  return run(async (actor) => {
    const brand = await createBrand(actor, { name: field(input, "name"), timezone: field(input, "timezone"), financialYearStart: field(input, "financialYearStart") });
    await rememberBrand(brand.id);
    revalidatePath("/", "layout");
    return brand;
  });
}

// One more than the limit is kept, so a longer list reaches the service and is refused there with a clear message.
const teamPeople = (value: unknown): TeamPerson[] =>
  Array.isArray(value)
    ? value.slice(0, MAX_TEAM_BATCH + 1).map((person) => ({ email: text(field(person, "email")), name: text(field(person, "name")), roles: textList(field(person, "roles")) }))
    : [];

/** Several accounts at once. The answer lists each person in the order sent: their temporary password, or why they weren't made. */
export async function createTeamAction(input: { people: unknown }): Promise<ActionResult<TeamResult[]>> {
  return run((actor) => createTeam(actor, teamPeople(input?.people)));
}

/** The business's name, time zone and financial-year start. Every screen reads them, so every screen is worked out again. */
export async function updateBusinessAction(input: { name: unknown; timezone: unknown; financialYearStart: unknown }): Promise<ActionResult<{ changed: boolean }>> {
  return run(async (actor) => {
    const result = await updateBusiness(actor, { name: field(input, "name"), timezone: field(input, "timezone"), financialYearStart: field(input, "financialYearStart") });
    revalidatePath("/", "layout");
    return result;
  });
}

export async function changeRolesAction(userId: unknown, roles: unknown): Promise<ActionResult<null>> {
  return run(async (actor) => {
    await changeRoles(actor, text(userId), textList(roles));
    return null;
  });
}

export async function setActiveAction(userId: unknown, active: unknown): Promise<ActionResult<null>> {
  return run(async (actor) => {
    await setActive(actor, text(userId), active === true);
    return null;
  });
}

export async function resetPasswordAction(userId: unknown): Promise<ActionResult<{ temporaryPassword: string }>> {
  return run((actor) => resetPassword(actor, text(userId)));
}

export async function resetTwoStepAction(userId: unknown): Promise<ActionResult<null>> {
  return run(async (actor) => {
    await resetTwoStep(actor, text(userId));
    return null;
  });
}

export async function unlockAccountAction(userId: unknown): Promise<ActionResult<null>> {
  return run(async (actor) => {
    await unlockAccount(actor, text(userId));
    return null;
  });
}

export async function setTwoStepRequiredAction(required: unknown): Promise<ActionResult<null>> {
  return run(async (actor) => {
    await setTwoStepRequired(actor, required === true);
    return null;
  });
}

type RoleFields = { name: unknown; description: unknown; permissions: unknown };

export async function createRoleAction(input: RoleFields): Promise<ActionResult<{ id: string }>> {
  return run((actor) => createRole(actor, { name: text(input?.name), description: text(input?.description), permissions: textList(input?.permissions) }));
}

export async function updateRoleAction(roleId: unknown, input: RoleFields): Promise<ActionResult<null>> {
  return run(async (actor) => {
    await updateRole(actor, text(roleId), { name: text(input?.name), description: text(input?.description), permissions: textList(input?.permissions) });
    return null;
  });
}

export async function deleteRoleAction(roleId: unknown): Promise<ActionResult<null>> {
  return run(async (actor) => {
    await deleteRole(actor, text(roleId));
    return null;
  });
}

// ── Connections: keys for the platforms the app reads by itself ───────────────────────────────────
// The key comes in through saveConnectionAction and is never sent back: the screen only ever gets the last four characters as a hint.

/** Saves a platform's key for this brand after trying it with the platform. */
export async function saveConnectionAction(input: { source: unknown; account: unknown; keys: unknown; autoSync: unknown; intervalMinutes: unknown }): Promise<ActionResult<{ id: string; detail: string }>> {
  return run((actor) => saveConnection(actor, { source: field(input, "source"), account: field(input, "account"), keys: field(input, "keys"), autoSync: field(input, "autoSync"), intervalMinutes: field(input, "intervalMinutes") }));
}

/** Tries a saved key again and says what it opens. */
export async function testConnectionAction(id: unknown): Promise<ActionResult<{ ok: boolean; message: string }>> {
  return run((actor) => testConnection(actor, text(id)));
}

export async function setScheduleAction(id: unknown, input: { autoSync: unknown; intervalMinutes: unknown }): Promise<ActionResult<null>> {
  return run(async (actor) => {
    await setSchedule(actor, text(id), { autoSync: field(input, "autoSync"), intervalMinutes: field(input, "intervalMinutes") });
    return null;
  });
}

/** "Sync now": asks the background importer to read it. */
export async function syncNowAction(id: unknown): Promise<ActionResult<{ queued: boolean }>> {
  return run((actor) => requestSync(actor, text(id)));
}

export async function syncAllAction(): Promise<ActionResult<{ queued: number }>> {
  return run((actor) => requestSyncAll(actor));
}

export async function removeConnectionAction(id: unknown): Promise<ActionResult<null>> {
  return run(async (actor) => {
    await removeConnection(actor, text(id));
    return null;
  });
}

// Webhooks: the addresses a platform calls. A new address comes back once, here, and is never readable again.
export async function createWebhookEndpointsAction(items: unknown): Promise<ActionResult<{ made: NewAddress[] }>> {
  return run(async (actor) => ({ made: await createEndpoints(actor, items) }));
}

export async function rotateWebhookEndpointAction(id: unknown): Promise<ActionResult<{ token: string }>> {
  return run((actor) => rotateEndpoint(actor, id));
}

export async function setWebhookActiveAction(id: unknown, active: unknown): Promise<ActionResult<null>> {
  return run(async (actor) => {
    await setEndpointActive(actor, id, active === true);
    return null;
  });
}

export async function deleteWebhookEndpointAction(id: unknown): Promise<ActionResult<null>> {
  return run(async (actor) => {
    await deleteEndpoint(actor, id);
    return null;
  });
}

export async function clearWebhookEventsAction(): Promise<ActionResult<{ removed: number }>> {
  return run(async (actor) => ({ removed: await clearEvents(actor) }));
}
