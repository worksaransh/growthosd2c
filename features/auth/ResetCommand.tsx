"use client";

import { Check, Copy, Mail } from "lucide-react";
import { useState } from "react";
import { resetCommand } from "@/lib/access/reset-command";
import { AUTH_INPUT } from "./ui";

/** The terminal command for resetting a password, with the visitor's own email filled in. Nothing is sent anywhere. */
export function ResetCommand() {
  const [email, setEmail] = useState("");
  const [copied, setCopied] = useState(false);
  const command = resetCommand(email);

  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard access can be blocked; the command is selectable as it is.
    }
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <label htmlFor="reset-email" className="text-sm font-medium">
          Your email <span className="font-normal text-muted">(fills in the command)</span>
        </label>
        <div className="relative">
          <Mail size={16} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            id="reset-email"
            type="email"
            autoComplete="off"
            spellCheck={false}
            autoCapitalize="none"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            className={AUTH_INPUT}
          />
        </div>
      </div>
      <div className="flex items-start gap-2 rounded-md border border-line-strong bg-wash py-1.5 pl-3 pr-1.5">
        <code className="min-w-0 flex-1 whitespace-pre-wrap break-words py-1.5 font-mono text-xs leading-relaxed">{command}</code>
        <button
          type="button"
          onClick={copy}
          aria-label={copied ? "Copied" : "Copy the command"}
          className="flex h-8 shrink-0 items-center gap-1.5 rounded px-2 text-xs font-medium text-ink-2 transition-colors hover:bg-wash hover:text-ink"
        >
          {copied ? <Check size={14} aria-hidden className="text-good" /> : <Copy size={14} aria-hidden />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}
