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

/**
 * A button that toggles a floating panel (a disclosure, not an ARIA menu: its contents are links, buttons and form fields in the page's own tab order).
 * Closes on outside click, on Escape, and when Tab moves focus out of it. Opening moves focus into the panel, so a keyboard or screen-reader user lands
 * on what opened; closing with Escape or by choosing an item returns focus to the button. Escape is taken here first (the capture phase), so inside
 * something that also closes on Escape (the mobile drawer) one press closes only the popover.
 */
export function Popover({ label, align = "left", buttonClassName = "", panelClassName = "", children }: PopoverProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();
  // Closing by Escape or by choosing an item hands focus back to the button; the effect below does it once the panel is gone.
  const [handBack, setHandBack] = useState(0);
  const closeAndReturn = () => {
    setOpen(false);
    setHandBack((count) => count + 1);
  };
  useEffect(() => {
    if (handBack > 0) root.current?.querySelector("button")?.focus();
  }, [handBack]);

  useEffect(() => {
    if (!open) return;
    // Into the panel, but onto the panel itself, not its first field: a text box would open the on-screen keyboard on a phone.
    if (panel.current && !panel.current.contains(document.activeElement)) panel.current.focus();
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      closeAndReturn();
    };
    // Focus leaving the whole popover (Tab past its last control) closes it. Focus landing on nothing (a click on plain text in the panel) doesn't.
    const onFocusOut = () => {
      setTimeout(() => {
        const active = document.activeElement;
        if (active && active !== document.body && !root.current?.contains(active)) setOpen(false);
      }, 0);
    };
    const node = root.current;
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    node?.addEventListener("focusout", onFocusOut);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
      node?.removeEventListener("focusout", onFocusOut);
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
          ref={panel}
          id={panelId}
          tabIndex={-1}
          className={`absolute z-30 mt-1.5 max-w-[calc(100vw-2rem)] rounded-lg border border-line bg-surface p-1 shadow-lg outline-none ${
            align === "right" ? "right-0" : "left-0"
          } ${panelClassName}`}
        >
          {children(closeAndReturn)}
        </div>
      )}
    </div>
  );
}
