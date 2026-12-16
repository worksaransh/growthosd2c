"use client";

import { ShieldCheck, X } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";

const KEY = "d2c.twoStepNudge.until";
const WEEK = 7 * 24 * 3600 * 1000;

/** A small reminder, shown in the status strip, to an account that signs in with a password alone. It can be put away for a week, and comes back after. */
const EVENT = "d2c:twoStepNudge";
const subscribe = (notify: () => void) => {
  window.addEventListener(EVENT, notify);
  return () => window.removeEventListener(EVENT, notify);
};

export function TwoStepNudge() {
  // Hidden on the server and until the browser has been asked, so a person who put it away never sees it flash.
  const show = useSyncExternalStore(subscribe, () => Date.now() > Number(window.localStorage.getItem(KEY) ?? 0), () => false);
  if (!show) return null;
  return (
    <div className="flex shrink-0 items-center gap-1.5 text-xs">
      <ShieldCheck size={14} aria-hidden className="shrink-0 text-ink-2" />
      <Link href="/account/two-step" className="font-medium text-ink underline underline-offset-2">
        Add two-step sign-in
      </Link>
      <button
        type="button"
        aria-label="Remind me in a week"
        onClick={() => {
          window.localStorage.setItem(KEY, String(Date.now() + WEEK));
          window.dispatchEvent(new Event(EVENT));
        }}
        className="rounded p-1 text-muted hover:bg-wash hover:text-ink"
      >
        <X size={14} aria-hidden />
      </button>
    </div>
  );
}
