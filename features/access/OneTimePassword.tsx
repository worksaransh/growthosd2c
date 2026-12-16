"use client";

import { Check, Copy, Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";

type Props = {
  heading: string;
  email: string;
  password: string;
  onDone: () => void;
};

/**
 * Shows a temporary password once. It lives only in this component's state: it isn't stored anywhere
 * the app can read it back, so closing this (or leaving the page) is the last chance to copy it.
 */
export function OneTimePassword({ heading, email, password, onDone }: Props) {
  const [shown, setShown] = useState(false);
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");

  async function copyToClipboard() {
    try {
      await navigator.clipboard.writeText(password);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  }

  return (
    <Notice tone="success" title={heading} live>
      <p>
        Temporary password for <strong className="text-ink">{email}</strong>. It is shown only now and can&apos;t be looked up later. They&apos;ll be asked to
        choose their own the first time they sign in.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <code
          aria-label={shown ? "Temporary password" : "Temporary password, hidden"}
          className="rounded-md border border-line-strong bg-page px-3 py-1.5 font-mono text-sm tracking-wide text-ink"
        >
          {shown ? password : "•".repeat(password.length)}
        </code>
        <Button size="sm" aria-pressed={shown} onClick={() => setShown((value) => !value)}>
          {shown ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />}
          {shown ? "Hide" : "Show"}
        </Button>
        <Button size="sm" onClick={copyToClipboard}>
          {copy === "copied" ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
          {copy === "copied" ? "Copied" : "Copy"}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone}>
          Done
        </Button>
      </div>
      {copy === "failed" && <p className="mt-2 text-xs">Couldn&apos;t copy automatically. Use Show, then copy it by hand.</p>}
    </Notice>
  );
}
