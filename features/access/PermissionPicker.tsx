"use client";

import { PERMISSIONS, PERMISSION_GROUPS, type PermissionKey } from "@/lib/access/permissions";
import { CHECKBOX, OPTION } from "./ui";

type Props = {
  value: PermissionKey[];
  onChange: (next: PermissionKey[]) => void;
  disabled?: boolean;
};

/** What a role allows, grouped the way the navigation is: dashboards, data imports, administration. */
export function PermissionPicker({ value, onChange, disabled }: Props) {
  function toggle(key: PermissionKey, checked: boolean) {
    onChange(checked ? [...value, key] : value.filter((existing) => existing !== key));
  }

  return (
    <div className="flex flex-col gap-4">
      {PERMISSION_GROUPS.map((group) => (
        <fieldset key={group} disabled={disabled} className="min-w-0">
          <legend className="text-sm font-medium">{group}</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {PERMISSIONS.filter((permission) => permission.group === group).map((permission) => (
              <label key={permission.key} className={OPTION}>
                <input
                  type="checkbox"
                  className={CHECKBOX}
                  checked={value.includes(permission.key)}
                  onChange={(event) => toggle(permission.key, event.target.checked)}
                />
                <span className="min-w-0">
                  <span className="block font-medium">{permission.label}</span>
                  <span className="block text-xs text-ink-2">{permission.description}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
