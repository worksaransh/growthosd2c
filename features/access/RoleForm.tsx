"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import { createRoleAction, updateRoleAction } from "@/app/(app)/settings/actions";
import { Button } from "@/components/ui/Button";
import type { PermissionKey } from "@/lib/access/permissions";
import type { RoleRow } from "@/lib/access/types";
import { PermissionPicker } from "./PermissionPicker";
import { FIELD } from "./ui";

type Props = {
  /** Present when editing an existing custom role. */
  initial: { id?: string; name: string; description: string; permissions: PermissionKey[] };
  /** Built-in roles, offered as a starting point to copy from. */
  templates: RoleRow[];
  onDone: () => void;
  onCancel: () => void;
};

export function RoleForm({ initial, templates, onDone, onCancel }: Props) {
  const editing = initial.id !== undefined;
  const titleId = useId();
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [permissions, setPermissions] = useState<PermissionKey[]>(initial.permissions);
  const [template, setTemplate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function copyFrom(roleId: string) {
    const source = templates.find((role) => role.id === roleId);
    if (source) setPermissions([...source.permissions]);
    setTemplate("");
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const fields = { name, description, permissions };
      const result = initial.id ? await updateRoleAction(initial.id, fields) : await createRoleAction(fields);
      if (result.ok) onDone();
      else setError(result.error);
    });
  }

  return (
    <form onSubmit={submit} aria-labelledby={titleId} className="flex flex-col gap-5 rounded-lg border border-line bg-surface p-5">
      <h3 id={titleId} className="text-base font-semibold">
        {editing ? `Edit ${initial.name}` : "Create a role"}
      </h3>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Name
          <input
            type="text"
            required
            autoComplete="off"
            name="role-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            className={FIELD}
            maxLength={40}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          <span>
            Description <span className="font-normal text-muted">(optional)</span>
          </span>
          <input
            type="text"
            autoComplete="off"
            name="role-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            className={FIELD}
            maxLength={200}
          />
        </label>
      </div>

      <label className="flex max-w-sm flex-col gap-1.5 text-sm font-medium">
        Start from a built-in role
        <select value={template} onChange={(event) => copyFrom(event.target.value)} className={FIELD}>
          <option value="">Copy its permissions…</option>
          {templates.map((role) => (
            <option key={role.id} value={role.id}>
              {role.name}
            </option>
          ))}
        </select>
        <span className="text-xs font-normal text-muted">Replaces the ticks below. You can still adjust them.</span>
      </label>

      <PermissionPicker value={permissions} onChange={setPermissions} disabled={pending} />

      {error && (
        <p role="alert" className="text-sm text-ink">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary" disabled={pending || permissions.length === 0}>
          {pending ? "Saving…" : editing ? "Save role" : "Create role"}
        </Button>
        <Button variant="ghost" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
