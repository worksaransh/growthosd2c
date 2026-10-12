"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

type PopoverProps = {
  /** Trigger button contents. Include any visually hidden prefix needed to name the control. */
  label: ReactNode;
  align?: "left" | "right";
  buttonClassName?: string;
  panelClassName?: string;
  children: (close: () => void) => ReactNode;
};

/** A button that toggles a floating panel. Closes on outside click and Escape. */
export function Popover({ label, align = "left", buttonClassName = "", panelClassName = "", children }: PopoverProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      root.current?.querySelector("button")?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((value) => !value)}
        className={buttonClassName}
      >
        {label}
      </button>
      {open && (
        <div
          id={panelId}
          className={`absolute z-30 mt-1.5 rounded-lg border border-line bg-surface p-1 shadow-lg ${
            align === "right" ? "right-0" : "left-0"
          } ${panelClassName}`}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}
