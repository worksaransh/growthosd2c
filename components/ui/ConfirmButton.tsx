"use client";

import { useState, type ReactNode } from "react";
import { Button } from "./Button";

type ConfirmButtonProps = {
  /** The resting button's content (usually an icon and a label). */
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void | Promise<void>;
  disabled?: boolean;
  variant?: "secondary" | "danger" | "ghost";
  size?: "md" | "sm";
};

/** A button that needs a second click to go through, for actions that can't be taken back. */
export function ConfirmButton({ children, confirmLabel, cancelLabel = "Keep it", onConfirm, disabled, variant = "secondary", size = "md" }: ConfirmButtonProps) {
  const [asking, setAsking] = useState(false);

  if (!asking) {
    return (
      <Button variant={variant} size={size} disabled={disabled} onClick={() => setAsking(true)}>
        {children}
      </Button>
    );
  }
  return (
    <span
      className="inline-flex flex-wrap items-center gap-2"
      onKeyDown={(event) => {
        if (event.key === "Escape") setAsking(false);
      }}
    >
      <Button
        variant="danger"
        size={size}
        autoFocus
        onClick={() => {
          setAsking(false);
          void onConfirm();
        }}
      >
        {confirmLabel}
      </Button>
      <Button variant="ghost" size={size} onClick={() => setAsking(false)}>
        {cancelLabel}
      </Button>
    </span>
  );
}
