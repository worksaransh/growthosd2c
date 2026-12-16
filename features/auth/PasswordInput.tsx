"use client";

import { Eye, EyeOff, Lock } from "lucide-react";
import { useState } from "react";
import { AUTH_INPUT } from "./ui";

type Props = {
  id: string;
  name: string;
  autoComplete: string;
  required?: boolean;
};

/** A password field that can be shown while typing, for the sign-in form (a Server Action reads it by `name`). */
export function PasswordInput({ id, name, autoComplete, required }: Props) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Lock size={16} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
      <input id={id} name={name} type={visible ? "text" : "password"} required={required} autoComplete={autoComplete} className={`${AUTH_INPUT} pr-10`} />
      <button
        type="button"
        onClick={() => setVisible((value) => !value)}
        aria-pressed={visible}
        aria-label={visible ? "Hide password" : "Show password"}
        className="absolute right-1.5 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded text-muted transition-colors hover:bg-wash hover:text-ink"
      >
        {visible ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
      </button>
    </div>
  );
}
