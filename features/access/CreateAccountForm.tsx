"use client";

import { useState, useTransition, type FormEvent } from "react";
import { createAccountAction } from "@/app/(app)/settings/actions";
import { Button } from "@/components/ui/Button";
import type { CreatedAccount, RoleRow } from "@/lib/access/types";
import { RolePicker } from "./RolePicker";
import { FIELD } from "./ui";

type Props = {
  roles: RoleRow[];
  canGiveOwner: boolean;
  onCreated: (account: CreatedAccount) => void;
  onCancel: () => void;
};

export function CreateAccountForm({ roles, canGiveOwner, onCreated, onCancel }: Props) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await createAccountAction({ email, name, roles: selected });
      if (result.ok) onCreated(result.data);
      else setError(result.error);
    });
  }

  return (
    <form onSubmit={submit} aria-labelledby="add-account-title" className="flex flex-col gap-5 rounded-lg border border-line bg-surface p-5">
      <div>
        <h2 id="add-account-title" className="text-base font-semibold">
          Add an account
        </h2>
        <p className="mt-1 text-sm text-ink-2">
          They get a temporary password, shown once on the next screen, and choose their own the first time they sign in.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Email
          <input
            type="email"
            required
            autoComplete="off"
            name="new-account-email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className={FIELD}
            placeholder="name@yourcompany.com"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          <span>
            Name <span className="font-normal text-muted">(optional)</span>
          </span>
          <input
            type="text"
            autoComplete="off"
            name="new-account-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            className={FIELD}
            maxLength={80}
          />
        </label>
      </div>

      <RolePicker roles={roles} value={selected} onChange={setSelected} canGiveOwner={canGiveOwner} legend="Roles (choose at least one)" />

      {error && (
        <p role="alert" className="text-sm text-ink">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary" disabled={pending || selected.length === 0}>
          {pending ? "Creating…" : "Create account"}
        </Button>
        <Button variant="ghost" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
