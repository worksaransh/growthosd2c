"use client";

import { OWNER_ROLE } from "@/lib/access/permissions";
import type { RoleRow } from "@/lib/access/types";
import { CHECKBOX, OPTION } from "./ui";

type Props = {
  roles: RoleRow[];
  value: string[];
  onChange: (next: string[]) => void;
  /** Only an Owner can give or remove the Owner role. */
  canGiveOwner: boolean;
  disabled?: boolean;
  legend?: string;
};

/** A checkbox per role. Accounts can have several; what they can do is the combination. */
export function RolePicker({ roles, value, onChange, canGiveOwner, disabled, legend = "Roles" }: Props) {
  function toggle(name: string, checked: boolean) {
    onChange(checked ? [...value, name] : value.filter((existing) => existing !== name));
  }

  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="text-sm font-medium">{legend}</legend>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {roles.map((role) => {
          const ownerLocked = role.name === OWNER_ROLE && !canGiveOwner;
          return (
            <label key={role.id} className={OPTION}>
              <input
                type="checkbox"
                className={CHECKBOX}
                checked={value.includes(role.name)}
                disabled={ownerLocked}
                onChange={(event) => toggle(role.name, event.target.checked)}
              />
              <span className="min-w-0">
                <span className="block font-medium">
                  {role.name}
                  {!role.builtIn && <span className="ml-1.5 text-xs font-normal text-muted">custom</span>}
                </span>
                <span className="block text-xs text-ink-2">{ownerLocked ? "Only an Owner can give or remove this role." : role.description || "No description."}</span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
