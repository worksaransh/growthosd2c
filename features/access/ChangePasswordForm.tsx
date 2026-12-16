"use client";

import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import { changePasswordAction } from "@/app/(account)/account/actions";
import { Button } from "@/components/ui/Button";
import { MIN_PASSWORD_LENGTH, validateNewPassword } from "@/lib/access/password-policy";
import { FIELD } from "./ui";

type Props = {
  email: string;
  /** On a temporary password: there is no way out of this screen except choosing a new one. */
  required: boolean;
};

export function ChangePasswordForm({ email, required }: Props) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const hint = next.length > 0 ? validateNewPassword(next, { email, current }) : null;
  const mismatch = confirm.length > 0 && confirm !== next;

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (next !== confirm) {
      setError("The two new passwords don't match.");
      return;
    }
    startTransition(async () => {
      // On success the server signs this person out and redirects to the sign-in page, so a result only comes back for a refusal.
      const form = new FormData();
      form.set("current", current);
      form.set("next", next);
      const result = await changePasswordAction(form);
      if (!result.ok) setError(result.error);
    });
  }

  return (
    <form onSubmit={submit} aria-labelledby="password-title" className="w-full max-w-sm space-y-5 rounded-lg border border-line bg-surface p-6">
      <div>
        <h1 id="password-title" className="text-xl font-semibold tracking-tight">
          {required ? "Choose a new password" : "Change password"}
        </h1>
        <p className="mt-1 text-sm text-ink-2">
          {required
            ? `You're signed in as ${email} with a temporary password. Choose your own to continue.`
            : `Signed in as ${email}. After you change it you'll sign in again with the new one.`}
        </p>
      </div>

      <label className="flex flex-col gap-1.5 text-sm font-medium">
        {required ? "Temporary password" : "Current password"}
        <input
          type="password"
          required
          autoComplete="current-password"
          value={current}
          onChange={(event) => setCurrent(event.target.value)}
          className={FIELD}
        />
      </label>

      <label className="flex flex-col gap-1.5 text-sm font-medium">
        New password
        <input
          type="password"
          required
          autoComplete="new-password"
          value={next}
          onChange={(event) => setNext(event.target.value)}
          aria-describedby="password-hint"
          className={FIELD}
        />
        <span id="password-hint" className="text-xs font-normal text-muted">
          {hint ?? `At least ${MIN_PASSWORD_LENGTH} characters.`}
        </span>
      </label>

      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Type it again
        <input
          type="password"
          required
          autoComplete="new-password"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          aria-invalid={mismatch}
          className={FIELD}
        />
        {mismatch && <span className="text-xs font-normal text-muted">The two don&apos;t match yet.</span>}
      </label>

      {error && (
        <p role="alert" className="text-sm text-ink">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary" disabled={pending || hint !== null || mismatch || current.length === 0 || next.length === 0}>
          {pending ? "Saving…" : "Save password"}
        </Button>
        {!required && (
          <Link href="/" className="inline-flex h-9 items-center rounded-md px-3.5 text-sm text-ink-2 hover:bg-wash hover:text-ink">
            Cancel
          </Link>
        )}
      </div>
    </form>
  );
}
