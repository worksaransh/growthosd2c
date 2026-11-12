"use client";

import { FROM_MODE_LABEL, type FromChoice, type FromMode } from "@/lib/costs/applies-from";
import { FIELD } from "@/features/access/ui";

type Props = {
  value: FromChoice;
  onChange: (next: FromChoice) => void;
  /** Which choices to offer. */
  modes?: FromMode[];
  disabled?: boolean;
  id: string;
};

/** "From the start", "from today" or "from a date": how a cost's start is chosen, shared by every cost form. */
export function FromPicker({ value, onChange, modes = ["start", "today", "date"], disabled, id }: Props) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        id={id}
        aria-label="Applies from"
        value={value.mode}
        disabled={disabled}
        onChange={(event) => onChange({ ...value, mode: event.target.value as FromMode })}
        className={`${FIELD} w-auto max-w-full`}
      >
        {modes.map((mode) => (
          <option key={mode} value={mode}>
            {FROM_MODE_LABEL[mode]}
          </option>
        ))}
      </select>
      {value.mode === "date" && (
        <input
          type="date"
          aria-label="Start date"
          value={value.date}
          disabled={disabled}
          onChange={(event) => onChange({ ...value, date: event.target.value })}
          className={`${FIELD} w-auto`}
        />
      )}
    </div>
  );
}
