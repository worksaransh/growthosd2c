"use server";

import { revalidatePath } from "next/cache";
import { changeRoles, createAccount, resetPassword, resetTwoStep, setActive, setTwoStepRequired, unlockAccount } from "@/lib/access/accounts";
import type { CurrentUser } from "@/lib/access/current-user";
import { AccessError } from "@/lib/access/errors";
import { createRole, deleteRole, updateRole } from "@/lib/access/roles";
import type { ActionResult, CreatedAccount } from "@/lib/access/types";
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
