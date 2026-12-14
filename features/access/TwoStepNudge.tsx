"use client";

import { ShieldCheck, X } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";

const KEY = "d2c.twoStepNudge.until";
const WEEK = 7 * 24 * 3600 * 1000;

/** A slim reminder to an account that signs in with a password alone. It can be put away for a week, and comes back after. */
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
    <div className="mb-4 flex items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2 text-sm">
      <ShieldCheck size={16} aria-hidden className="shrink-0 text-ink-2" />
      <p className="min-w-0 flex-1 text-ink-2">
        Your sign-in has a password only.{" "}
        <Link href="/account/two-step" className="font-medium text-ink underline underline-offset-2">
          Add a code from your phone
        </Link>
      </p>
      <button
        type="button"
        aria-label="Remind me in a week"
        onClick={() => {
          window.localStorage.setItem(KEY, String(Date.now() + WEEK));
          window.dispatchEvent(new Event(EVENT));
        }}
        className="rounded p-1 text-muted hover:bg-wash hover:text-ink"
      >
        <X size={16} aria-hidden />
      </button>
    </div>
  );
}
