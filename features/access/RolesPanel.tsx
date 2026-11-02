"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { deleteRoleAction } from "@/app/(app)/settings/actions";
import { Button } from "@/components/ui/Button";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { ALL_PERMISSIONS, PERMISSIONS, PERMISSION_GROUPS, type PermissionKey } from "@/lib/access/permissions";
import type { RoleRow } from "@/lib/access/types";
import { RoleForm } from "./RoleForm";

const PILL = "inline-flex items-center rounded-full border border-line px-2 py-0.5 align-middle text-[11px] font-medium uppercase tracking-wide text-ink-2";

function Summary({ permissions }: { permissions: PermissionKey[] }) {
  if (permissions.length === ALL_PERMISSIONS.length) return <p className="text-sm">Everything, including accounts and roles.</p>;
  return (
    <dl className="flex flex-col gap-1 text-sm">
      {PERMISSION_GROUPS.map((group) => {
        const labels = PERMISSIONS.filter((permission) => permission.group === group && permissions.includes(permission.key)).map((permission) => permission.label);
        if (labels.length === 0) return null;
        return (
          <div key={group} className="flex flex-wrap gap-x-1.5">
            <dt className="text-muted">{group}:</dt>
            <dd>{labels.join(", ")}</dd>
          </div>
        );
      })}
    </dl>
  );
}

type Props = { roles: RoleRow[] };

export function RolesPanel({ roles }: Props) {
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const builtIn = roles.filter((role) => role.builtIn);
  const custom = roles.filter((role) => !role.builtIn);

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="custom-roles" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 id="custom-roles" className="text-base font-semibold">
              Custom roles
            </h2>
            <p className="text-sm text-ink-2">For people who need a different mix than the built-in roles give.</p>
          </div>
          {!adding && (
            <Button variant="primary" onClick={() => setAdding(true)}>
              <Plus size={16} aria-hidden />
              Create role
            </Button>
          )}
        </div>

        {adding && (
          <RoleForm initial={{ name: "", description: "", permissions: [] }} templates={builtIn} onDone={() => setAdding(false)} onCancel={() => setAdding(false)} />
        )}

        {custom.length === 0 && !adding && (
          <p className="rounded-lg border border-dashed border-line-strong px-4 py-6 text-sm text-ink-2">
            No custom roles yet. Create one when someone should see something the built-in roles don&apos;t combine, such as Meta Ads and Inventory.
          </p>
        )}

        {custom.map((role) =>
          editingId === role.id ? (
            <RoleForm
              key={role.id}
              initial={{ id: role.id, name: role.name, description: role.description, permissions: role.permissions }}
              templates={builtIn}
              onDone={() => setEditingId(null)}
              onCancel={() => setEditingId(null)}
            />
          ) : (
            <CustomRoleCard key={role.id} role={role} onEdit={() => setEditingId(role.id)} />
          ),
        )}
      </section>

      <section aria-labelledby="built-in-roles" className="flex flex-col gap-3">
        <div>
          <h2 id="built-in-roles" className="text-base font-semibold">
            Built-in roles
          </h2>
          <p className="text-sm text-ink-2">Fixed in the app. An account can have several; what it can do is everything they allow together.</p>
        </div>
        <ul className="flex flex-col gap-3">
          {builtIn.map((role) => (
            <li key={role.id}>
              <RoleCard role={role} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function RoleCard({ role, children }: { role: RoleRow; children?: React.ReactNode }) {
  return (
    <article className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-semibold">
            {role.name} <span className={PILL}>{role.builtIn ? "Built-in" : "Custom"}</span>
          </h3>
          {role.description && <p className="mt-0.5 text-sm text-ink-2">{role.description}</p>}
        </div>
        <p className="text-xs text-muted">
          {role.users} account{role.users === 1 ? "" : "s"}
        </p>
      </div>
      <Summary permissions={role.permissions} />
      {children}
    </article>
  );
}

function CustomRoleCard({ role, onEdit }: { role: RoleRow; onEdit: () => void }) {
  const [problem, setProblem] = useState<string | null>(null);

  async function remove() {
    setProblem(null);
    const result = await deleteRoleAction(role.id);
    if (!result.ok) setProblem(result.error);
  }

  return (
    <RoleCard role={role}>
      <div className="-ml-2.5 flex flex-wrap items-center gap-x-0.5">
        <Button variant="ghost" size="sm" onClick={onEdit}>
          <Pencil size={14} aria-hidden />
          Edit
          <span className="sr-only"> {role.name}</span>
        </Button>
        <ConfirmButton variant="ghost" size="sm" confirmLabel="Yes, delete" onConfirm={remove}>
          <Trash2 size={14} aria-hidden />
          Delete
          <span className="sr-only"> {role.name}</span>
        </ConfirmButton>
      </div>
      {problem && (
        <p role="alert" className="text-sm text-ink">
          {problem}
        </p>
      )}
    </RoleCard>
  );
}
