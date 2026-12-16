"use client";

import { useState, useTransition, type FormEvent } from "react";
import { addExistingMemberAction } from "@/app/(app)/settings/actions";
import { Button } from "@/components/ui/Button";
import type { RoleRow } from "@/lib/access/types";
import { RolePicker } from "./RolePicker";
import { FIELD } from "./ui";

type Props = {
  roles: RoleRow[];
  canGiveOwner: boolean;
  onAdded: (email: string) => void;
  onCancel: () => void;
};

/** Gives someone who already has an account (made for another of your brands) access to this one, with roles chosen here. */
export function AddExistingForm({ roles, canGiveOwner, onAdded, onCancel }: Props) {
  const [email, setEmail] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await addExistingMemberAction({ email, roles: selected });
      if (result.ok) onAdded(result.data.email);
      else setError(result.error);
    });
  }

  return (
    <form onSubmit={submit} aria-labelledby="add-existing-title" className="flex flex-col gap-5 rounded-lg border border-line bg-surface p-5">
      <div>
        <h2 id="add-existing-title" className="text-base font-semibold">
          Add an existing person
        </h2>
        <p className="mt-1 text-sm text-ink-2">
          For someone who already signs in to another of your brands. They keep their password and authenticator, and their roles in other brands don&apos;t change. Roles here are chosen
          below and apply to this brand only.
        </p>
      </div>

      <label className="flex max-w-md flex-col gap-1.5 text-sm font-medium">
        Their email
        <input
          type="email"
          required
          autoComplete="off"
          name="existing-account-email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className={FIELD}
          placeholder="name@yourcompany.com"
        />
      </label>

      <RolePicker roles={roles} value={selected} onChange={setSelected} canGiveOwner={canGiveOwner} legend="Roles in this brand (choose at least one)" />

      {error && (
        <p role="alert" className="text-sm text-ink">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary" disabled={pending || selected.length === 0 || email.trim() === ""}>
          {pending ? "Adding…" : "Give access"}
        </Button>
        <Button variant="ghost" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
