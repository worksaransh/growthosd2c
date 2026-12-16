"use client";

import { CircleCheck, CircleMinus, KeyRound, LockOpen, Pencil, ShieldCheck, ShieldOff, UserCheck, UserPlus, UserX } from "lucide-react";
import { Fragment, useMemo, useState, useTransition } from "react";
import { changeRolesAction, resetPasswordAction, resetTwoStepAction, setActiveAction, unlockAccountAction } from "@/app/(app)/settings/actions";
import { Button } from "@/components/ui/Button";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { formatWhen } from "@/features/imports/format";
import { OWNER_ROLE, isOwner, type PermissionKey } from "@/lib/access/permissions";
import { canActOn, type Actor } from "@/lib/access/rules";
import type { CreatedAccount, RoleRow, UserRow } from "@/lib/access/types";
import { AddExistingForm } from "./AddExistingForm";
import { CreateAccountForm } from "./CreateAccountForm";
import { OneTimePassword } from "./OneTimePassword";
import { RolePicker } from "./RolePicker";

export type Viewer = { id: string; roles: string[]; permissions: PermissionKey[] };

type PanelProps = { users: UserRow[]; roles: RoleRow[]; viewer: Viewer; timeZone: string };

const PILL = "inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-ink-2";

export function UsersPanel({ users, roles, viewer, timeZone }: PanelProps) {
  const [adding, setAdding] = useState(false);
  const [addingExisting, setAddingExisting] = useState(false);
  const [addedExisting, setAddedExisting] = useState<string | null>(null);
  const [created, setCreated] = useState<CreatedAccount | null>(null);
  const [reset, setReset] = useState<{ email: string; password: string } | null>(null);
  const actor = useMemo<Actor>(() => ({ id: viewer.id, roles: viewer.roles, permissions: new Set(viewer.permissions) }), [viewer]);
  const viewerIsOwner = isOwner(viewer.roles);
  const active = users.filter((user) => user.isActive).length;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-2">
          {users.length} account{users.length === 1 ? "" : "s"} · {active} active
        </p>
        {!adding && !addingExisting && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => setAddingExisting(true)}>
              <UserCheck size={16} aria-hidden />
              Add an existing person
            </Button>
            <Button variant="primary" onClick={() => setAdding(true)}>
              <UserPlus size={16} aria-hidden />
              Add account
            </Button>
          </div>
        )}
      </div>

      {addedExisting && (
        <p role="status" className="rounded-lg border border-line bg-surface px-4 py-3 text-sm">
          {addedExisting} now has access to this brand. They sign in as they always do; nothing was sent to them and their password is unchanged.
        </p>
      )}
      {addingExisting && (
        <AddExistingForm
          roles={roles}
          canGiveOwner={viewerIsOwner}
          onAdded={(email) => {
            setAddingExisting(false);
            setAddedExisting(email);
          }}
          onCancel={() => setAddingExisting(false)}
        />
      )}

      {created && (
        <OneTimePassword heading="Account created" email={created.email} password={created.temporaryPassword} onDone={() => setCreated(null)} />
      )}
      {reset && <OneTimePassword heading="Password reset" email={reset.email} password={reset.password} onDone={() => setReset(null)} />}

      {adding && (
        <CreateAccountForm
          roles={roles}
          canGiveOwner={viewerIsOwner}
          onCreated={(account) => {
            setAdding(false);
            setCreated(account);
          }}
          onCancel={() => setAdding(false)}
        />
      )}

      <div role="region" aria-label="Accounts" tabIndex={0} className="relative overflow-x-auto rounded-lg border border-line bg-surface">
        <table className="min-w-full border-collapse text-left text-sm">
          <caption className="sr-only">Accounts and their roles</caption>
          <thead>
            <tr className="border-b border-line text-xs text-muted">
              <th scope="col" className="px-4 py-2.5 font-medium">
                Account
              </th>
              {/* On a phone these three live under the name instead, so nothing scrolls out of view. */}
              <th scope="col" className="hidden px-3 py-2.5 font-medium md:table-cell">
                Roles
              </th>
              <th scope="col" className="hidden px-3 py-2.5 font-medium md:table-cell">
                Status
              </th>
              <th scope="col" className="hidden px-3 py-2.5 font-medium md:table-cell">
                Last sign-in
              </th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <AccountRow
                key={user.id}
                user={user}
                roles={roles}
                actor={actor}
                viewerIsOwner={viewerIsOwner}
                timeZone={timeZone}
                onReset={(email, password) => setReset({ email, password })}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function RolePills({ user }: { user: UserRow }) {
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label={`Roles of ${user.email}`}>
      {user.roles.length === 0 ? (
        <li className="text-muted">No roles</li>
      ) : (
        user.roles.map((role) => (
          <li key={role} className={PILL}>
            {role === OWNER_ROLE && <CircleCheck size={12} aria-hidden className="text-good" />}
            {role}
          </li>
        ))
      )}
    </ul>
  );
}

function StatusPill({ user }: { user: UserRow }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {user.otherBrands > 0 && (
        <span className={PILL} title="Their password and authenticator are shared with their other brands">
          Also in {user.otherBrands} other {user.otherBrands === 1 ? "brand" : "brands"}
        </span>
      )}
      <span className={PILL}>
        {user.isActive ? <CircleCheck size={12} aria-hidden className="text-good" /> : <CircleMinus size={12} aria-hidden className="text-muted" />}
        {user.isActive ? "Active" : "Disabled"}
      </span>
      {user.isActive && user.twoStepEnabled && (
        <span className={PILL}>
          <ShieldCheck size={12} aria-hidden className="text-good" />
          Two-step
        </span>
      )}
      {user.isActive && user.locked && (
        <span className={PILL}>
          <ShieldOff size={12} aria-hidden className="text-warning" />
          Paused
        </span>
      )}
    </span>
  );
}

type RowProps = {
  user: UserRow;
  roles: RoleRow[];
  actor: Actor;
  viewerIsOwner: boolean;
  timeZone: string;
  onReset: (email: string, password: string) => void;
};

function AccountRow({ user, roles, actor, viewerIsOwner, timeZone, onReset }: RowProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<string[]>(user.roles);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const isSelf = user.id === actor.id;
  const mayAct = canActOn(actor, { roles: user.roles }).ok;
  const lastSignIn = user.lastLoginAt ? formatWhen(user.lastLoginAt, timeZone) : null;

  function startEditing() {
    setProblem(null);
    setDraft(user.roles);
    setEditing(true);
  }

  function saveRoles() {
    setProblem(null);
    startTransition(async () => {
      const result = await changeRolesAction(user.id, draft);
      if (result.ok) setEditing(false);
      else setProblem(result.error);
    });
  }

  async function setActive(next: boolean) {
    setProblem(null);
    const result = await setActiveAction(user.id, next);
    if (!result.ok) setProblem(result.error);
  }

  async function resetPassword() {
    setProblem(null);
    const result = await resetPasswordAction(user.id);
    if (result.ok) onReset(user.email, result.data.temporaryPassword);
    else setProblem(result.error);
  }

  async function resetTwoStep() {
    setProblem(null);
    const result = await resetTwoStepAction(user.id);
    if (!result.ok) setProblem(result.error);
  }

  async function unlock() {
    setProblem(null);
    const result = await unlockAccountAction(user.id);
    if (!result.ok) setProblem(result.error);
  }

  return (
    <Fragment>
      <tr className={`align-top ${editing ? "" : "border-b border-line last:border-b-0"}`}>
        <td className="px-4 py-3">
          <p className="max-w-64 truncate font-medium md:max-w-64" title={user.email}>
            {user.name ?? user.email}
            {isSelf && <span className={`${PILL} ml-2 align-middle`}>You</span>}
          </p>
          {user.name && <p className="max-w-64 truncate text-xs text-muted">{user.email}</p>}

          {/* Roles and status, under the name on narrow screens (the columns for them are hidden there). */}
          <div className="mt-2 flex flex-col gap-1.5 md:hidden">
            <RolePills user={user} />
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <StatusPill user={user} />
              {user.isActive && user.mustChangePassword && <span className="text-xs text-muted">On a temporary password</span>}
            </div>
            <p className="text-xs text-muted">Last sign-in: {lastSignIn ?? "Never"}</p>
          </div>

          {mayAct ? (
            <div className="-ml-2.5 mt-1 flex flex-wrap items-center gap-x-0.5">
              {!editing && (
                <Button variant="ghost" size="sm" onClick={startEditing} disabled={pending}>
                  <Pencil size={14} aria-hidden />
                  Edit roles
                  <span className="sr-only"> of {user.email}</span>
                </Button>
              )}
              {!isSelf && (
                <ConfirmButton variant="ghost" size="sm" confirmLabel="Yes, reset it" onConfirm={resetPassword}>
                  <KeyRound size={14} aria-hidden />
                  Reset password
                  <span className="sr-only"> for {user.email}</span>
                </ConfirmButton>
              )}
              {!isSelf && user.twoStepEnabled && (
                <ConfirmButton variant="ghost" size="sm" confirmLabel="Yes, reset it" onConfirm={resetTwoStep}>
                  <ShieldOff size={14} aria-hidden />
                  Reset two-step
                  <span className="sr-only"> for {user.email}</span>
                </ConfirmButton>
              )}
              {user.locked && (
                <Button variant="ghost" size="sm" onClick={unlock}>
                  <LockOpen size={14} aria-hidden />
                  Unlock
                  <span className="sr-only"> {user.email}</span>
                </Button>
              )}
              {!isSelf &&
                (user.isActive ? (
                  <ConfirmButton variant="ghost" size="sm" confirmLabel="Yes, disable" onConfirm={() => setActive(false)}>
                    <UserX size={14} aria-hidden />
                    Disable
                    <span className="sr-only"> {user.email}</span>
                  </ConfirmButton>
                ) : (
                  <Button variant="ghost" size="sm" onClick={() => setActive(true)}>
                    <UserCheck size={14} aria-hidden />
                    Enable
                    <span className="sr-only"> {user.email}</span>
                  </Button>
                ))}
            </div>
          ) : (
            <p className="mt-1 text-xs text-muted">Only an Owner can change this account.</p>
          )}
          {problem && !editing && (
            <p role="alert" className="mt-1 max-w-64 text-xs text-ink">
              {problem}
            </p>
          )}
        </td>

        <td className="hidden px-3 py-3 md:table-cell">
          <RolePills user={user} />
        </td>

        <td className="hidden px-3 py-3 whitespace-nowrap md:table-cell">
          <StatusPill user={user} />
          {user.isActive && user.mustChangePassword && <p className="mt-1 text-xs text-muted">On a temporary password</p>}
        </td>

        <td className="hidden px-3 py-3 whitespace-nowrap md:table-cell">{lastSignIn ?? <span className="text-muted">Never</span>}</td>
      </tr>

      {editing && (
        // The editor gets a row of its own, as wide as the table, so a long list of roles never squeezes the other columns.
        <tr className="border-b border-line bg-wash last:border-b-0">
          <td colSpan={4} className="px-4 py-4">
            <div className="flex flex-col gap-3">
              <RolePicker roles={roles} value={draft} onChange={setDraft} canGiveOwner={viewerIsOwner} disabled={pending} legend={`Roles for ${user.email}`} />
              {problem && (
                <p role="alert" className="text-sm text-ink">
                  {problem}
                </p>
              )}
              <div className="flex items-center gap-2">
                <Button variant="primary" size="sm" onClick={saveRoles} disabled={pending || draft.length === 0}>
                  {pending ? "Saving…" : "Save roles"}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setEditing(false)} disabled={pending}>
                  Cancel
                </Button>
              </div>
            </div>
          </td>
        </tr>
      )}
    </Fragment>
  );
}
