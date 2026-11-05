"use client";

import { LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

type Props = {
  children: ReactNode;
  pendingLabel: string;
  /** For a form that submits through an event handler, where the browser's own form status doesn't apply. */
  pending?: boolean;
};

/** The form's submit button: shows that something is happening while the Server Action runs, and can't be pressed twice. */
export function SubmitButton({ children, pendingLabel, pending }: Props) {
  const status = useFormStatus();
  const busy = pending ?? status.pending;
  return (
    <button
      type="submit"
      disabled={busy}
      className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-md bg-ink px-3.5 text-sm font-medium text-page transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-70"
    >
      {busy ? (
        <>
          <LoaderCircle size={16} aria-hidden className="animate-spin" />
          {pendingLabel}
        </>
      ) : (
        children
      )}
    </button>
  );
}
