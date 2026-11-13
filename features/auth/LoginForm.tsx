"use client";

import { ArrowLeft, KeyRound, Mail, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import { signInAction, type SignInState } from "@/app/login/actions";
import { Notice } from "@/components/ui/Notice";
import { InstallLink } from "@/features/pwa/InstallButton";
import { PasswordInput } from "./PasswordInput";
import { SubmitButton } from "./SubmitButton";
import { AUTH_INPUT } from "./ui";

type Stage = "password" | "code";
type CodeKind = "app" | "recovery";

const text = (value: FormDataEntryValue | null): string => (typeof value === "string" ? value : "");

/**
 * Sign-in in up to two steps. The password step asks the server; if the account uses an authenticator app the
 * server says so, and the code step sends the same email and password again with the code. They are kept only in
 * this component's memory for that, never put back into the page.
 */
export function LoginForm({ notice }: { notice: "password-changed" | null }) {
  const [stage, setStage] = useState<Stage>("password");
  const [kind, setKind] = useState<CodeKind>("app");
  const [failure, setFailure] = useState<SignInState | null>(null);
  const [credentials, setCredentials] = useState<{ email: string; password: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const attempt = stage === "code" && credentials ? credentials : { email: text(fields.get("email")), password: text(fields.get("password")) };

    const body = new FormData();
    body.set("email", attempt.email);
    body.set("password", attempt.password);
    body.set("code", stage === "code" ? text(fields.get("code")) : "");

    setFailure(null);
    startTransition(async () => {
      const result = await signInAction(body);
      if (result.status === "two_step_required") {
        setCredentials(attempt);
        setKind("app");
        setStage("code");
        return;
      }
      setFailure(result.status);
    });
  }

  function backToPassword() {
    setStage("password");
    setCredentials(null);
    setFailure(null);
  }

  if (stage === "code") {
    return (
      <div className="space-y-6">
        <header>
          <span aria-hidden className="mb-4 flex size-10 items-center justify-center rounded-lg border border-line-strong text-ink-2">
            <ShieldCheck size={20} />
          </span>
          <h1 className="text-2xl font-semibold tracking-tight">Two-step sign-in</h1>
          <p className="mt-1.5 text-sm text-ink-2">
            {kind === "app"
              ? `Open your authenticator app and type the 6-digit code for ${credentials?.email}.`
              : "Type one of the recovery codes you saved when you set up two-step sign-in. Each works once."}
          </p>
        </header>

        {failure === "invalid_code" && (
          <Notice tone="error" title={kind === "app" ? "That code didn't work" : "That recovery code didn't work"}>
            {kind === "app"
              ? "Codes change every 30 seconds, so use the one showing now. If it keeps failing, check your phone's clock is set automatically."
              : "Check it against your saved list. A code that was used once no longer works."}
          </Notice>
        )}
        {failure === "paused" && (
          <Notice tone="error" title="Paused for a few minutes">
            There were too many wrong tries. Try again in 15 minutes, or ask an Owner or Admin to unlock the account.
          </Notice>
        )}
        {failure === "unavailable" && <Unavailable />}

        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="code" className="text-sm font-medium">
              {kind === "app" ? "Authenticator code" : "Recovery code"}
            </label>
            <div className="relative">
              <KeyRound size={16} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                key={kind}
                id="code"
                name="code"
                required
                autoFocus
                autoComplete="one-time-code"
                autoCapitalize={kind === "app" ? "none" : "characters"}
                spellCheck={false}
                inputMode={kind === "app" ? "numeric" : "text"}
                pattern={kind === "app" ? "[0-9 ]*" : undefined}
                maxLength={kind === "app" ? 7 : 24}
                placeholder={kind === "app" ? "123 456" : "ABCD-EFGH-JKMN-PQRS"}
                className={`${AUTH_INPUT} font-mono tracking-widest`}
              />
            </div>
          </div>

          <SubmitButton pending={pending} pendingLabel="Checking…">
            Verify and sign in
          </SubmitButton>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
          <button
            type="button"
            onClick={() => {
              setKind(kind === "app" ? "recovery" : "app");
              setFailure(null);
            }}
            className="text-ink-2 underline-offset-4 hover:text-ink hover:underline"
          >
            {kind === "app" ? "Use a recovery code instead" : "Use the app code instead"}
          </button>
          <button type="button" onClick={backToPassword} className="inline-flex items-center gap-1 text-ink-2 underline-offset-4 hover:text-ink hover:underline">
            <ArrowLeft size={14} aria-hidden />
            Back
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Welcome back</h1>
        <p className="mt-1.5 text-sm text-ink-2">Sign in to the D2C Growth Command Center.</p>
      </header>

      {(failure === "invalid" || failure === "paused") && (
        <Notice tone="error" title="Invalid email or password">
          Check the email below: browsers sometimes fill in an old saved login. After five wrong tries in a row an account is paused for 15 minutes.
        </Notice>
      )}
      {failure === "unavailable" && <Unavailable />}
      {notice === "password-changed" && !failure && (
        <Notice tone="success" live>
          Password saved. Sign in with your new one.
        </Notice>
      )}

      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="email" className="text-sm font-medium">
            Email
          </label>
          <div className="relative">
            <Mail size={16} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              id="email"
              name="email"
              type="email"
              required
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              autoFocus
              className={AUTH_INPUT}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="password" className="text-sm font-medium">
              Password
            </label>
            <Link href="/forgot-password" className="text-sm text-ink-2 underline-offset-4 hover:text-ink hover:underline">
              Forgot password?
            </Link>
          </div>
          <PasswordInput id="password" name="password" autoComplete="current-password" required />
        </div>

        <SubmitButton pending={pending} pendingLabel="Signing in…">
          Sign in
        </SubmitButton>
      </form>

      <div className="flex flex-col items-center gap-2 text-center">
        <p className="text-xs text-muted">No account yet? Ask an Owner or Admin to add you.</p>
        <InstallLink />
      </div>
    </div>
  );
}

function Unavailable() {
  return (
    <Notice tone="warning" title="Sign-in isn't available right now">
      That&apos;s not a problem with your login. The database may not be running: close this window and start the app again from the{" "}
      <strong>D2C Command Center</strong> shortcut (or run <code className="font-mono text-xs">npm run app</code>), then try again.
    </Notice>
  );
}
