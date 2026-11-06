"use client";

import { Check, Copy, Download, ShieldCheck, ShieldOff, Smartphone } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import {
  confirmTwoStepSetupAction,
  disableTwoStepAction,
  regenerateRecoveryCodesAction,
  startTwoStepSetupAction,
} from "@/app/(account)/account/two-step/actions";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import type { TwoStepSetup, TwoStepStatus } from "@/lib/access/two-step";
import { FIELD } from "./ui";

type View =
  | { name: "overview" }
  | { name: "setup"; setup: TwoStepSetup }
  | { name: "codes"; codes: string[]; heading: string }
  | { name: "confirm"; purpose: "disable" | "regenerate" };

const CARD = "w-full max-w-md space-y-5 rounded-lg border border-line bg-surface p-6";

export function TwoStepPanel({ email, status }: { email: string; status: TwoStepStatus }) {
  const router = useRouter();
  const [view, setView] = useState<View>({ name: "overview" });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function begin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget); // the password goes in as form data so it stays out of the development log
    setError(null);
    startTransition(async () => {
      const result = await startTwoStepSetupAction(form);
      if (result.ok) setView({ name: "setup", setup: result.data });
      else setError(result.error);
    });
  }

  if (view.name === "setup") {
    return (
      <SetupStep
        email={email}
        setup={view.setup}
        onCancel={() => {
          setView({ name: "overview" });
          setError(null);
        }}
        onDone={(codes) => {
          setView({ name: "codes", codes, heading: "Two-step sign-in is on" });
          router.refresh();
        }}
      />
    );
  }

  if (view.name === "codes") {
    return <RecoveryCodes email={email} heading={view.heading} codes={view.codes} onDone={() => router.push("/")} />;
  }

  if (view.name === "confirm") {
    return (
      <ConfirmStep
        purpose={view.purpose}
        onCancel={() => setView({ name: "overview" })}
        onDone={(codes) => {
          if (view.purpose === "regenerate" && codes) setView({ name: "codes", codes, heading: "New recovery codes" });
          else setView({ name: "overview" });
          router.refresh();
        }}
      />
    );
  }

  return (
    <div className={CARD}>
      <div className="flex items-start gap-3">
        <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-line-strong text-ink-2">
          {status.enabled ? <ShieldCheck size={20} className="text-good" /> : <ShieldOff size={20} />}
        </span>
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Two-step sign-in</h1>
          <p className="mt-1 text-sm text-ink-2">
            {status.enabled
              ? "After your password, sign-in asks for the 6-digit code your authenticator app shows. The code changes every 30 seconds."
              : "Adds a code from an authenticator app to your password, so a stolen or guessed password isn't enough to get in."}
          </p>
        </div>
      </div>

      {status.requiredByBusiness && !status.enabled && (
        <Notice tone="warning" title="Required here">
          An Owner has made two-step sign-in compulsory. Set it up to carry on to the dashboard.
        </Notice>
      )}

      {error && <Notice tone="error">{error}</Notice>}

      {status.enabled ? (
        <>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-md border border-line p-3">
              <dt className="text-xs text-muted">Status</dt>
              <dd className="mt-0.5 font-medium">On</dd>
            </div>
            <div className="rounded-md border border-line p-3">
              <dt className="text-xs text-muted">Recovery codes left</dt>
              <dd className="mt-0.5 font-medium">{status.recoveryCodesLeft}</dd>
            </div>
          </dl>
          {status.recoveryCodesLeft <= 2 && (
            <Notice tone="warning" title={status.recoveryCodesLeft === 0 ? "No recovery codes left" : "Running low on recovery codes"}>
              If you lose your phone you&apos;ll need one to get in. Get a new set below.
            </Notice>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => setView({ name: "confirm", purpose: "regenerate" })}>Get new recovery codes</Button>
            {!status.requiredByBusiness && (
              <Button variant="danger" onClick={() => setView({ name: "confirm", purpose: "disable" })}>
                Turn off
              </Button>
            )}
            <Link href="/" className={buttonClasses("ghost")}>
              Back to the app
            </Link>
          </div>
        </>
      ) : (
        <form onSubmit={begin} className="space-y-4">
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Your password
            <input name="password" type="password" required autoComplete="current-password" className={FIELD} />
            <span className="text-xs font-normal text-muted">Asked again, because this changes how anyone gets into your account.</span>
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" variant="primary" disabled={pending}>
              <Smartphone size={16} aria-hidden />
              {pending ? "Getting ready…" : "Set up authenticator app"}
            </Button>
            {!status.requiredByBusiness && (
              <Link href="/" className={buttonClasses("ghost")}>
                Not now
              </Link>
            )}
          </div>
        </form>
      )}
      <p className="text-xs text-muted">Signed in as {email}.</p>
    </div>
  );
}

function SetupStep({ email, setup, onCancel, onDone }: { email: string; setup: TwoStepSetup; onCancel: () => void; onDone: (codes: string[]) => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const form = new FormData();
      form.set("code", code);
      const result = await confirmTwoStepSetupAction(form);
      if (result.ok) onDone(result.data.recoveryCodes);
      else setError(result.error);
    });
  }

  return (
    <form onSubmit={submit} className={CARD} aria-labelledby="setup-title">
      <div>
        <h1 id="setup-title" className="text-xl font-semibold tracking-tight">
          Set up your authenticator app
        </h1>
        <p className="mt-1 text-sm text-ink-2">Works with Google Authenticator, Microsoft Authenticator, Authy, 1Password and similar apps.</p>
      </div>

      <ol className="space-y-5 text-sm">
        <li className="space-y-3">
          <p>
            <span className="font-medium">1.</span> In the app, add an account and scan this code.
          </p>
          <div
            role="img"
            aria-label={`QR code to add ${email} to your authenticator app`}
            className="mx-auto w-48 rounded-md bg-white p-1 [&>svg]:h-auto [&>svg]:w-full"
            // The SVG is built on the server from the setup address; it holds only drawing shapes.
            dangerouslySetInnerHTML={{ __html: setup.qrSvg }}
          />
          <details className="rounded-md border border-line px-3 py-2">
            <summary className="cursor-pointer text-ink-2">Can&apos;t scan? Enter the key by hand</summary>
            <p className="mt-2 text-xs text-muted">Choose “enter a setup key”, then type this (time-based, 6 digits):</p>
            <code className="mt-1 block break-all rounded bg-page px-2 py-1.5 font-mono text-sm tracking-wider">{setup.secret}</code>
          </details>
        </li>
        <li className="space-y-1.5">
          <label htmlFor="setup-code" className="block">
            <span className="font-medium">2.</span> Type the 6-digit code the app shows now.
          </label>
          <input
            id="setup-code"
            required
            autoFocus
            autoComplete="one-time-code"
            inputMode="numeric"
            pattern="[0-9 ]*"
            maxLength={7}
            placeholder="123 456"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            className={`${FIELD} font-mono tracking-widest`}
          />
        </li>
      </ol>

      {error && <Notice tone="error">{error}</Notice>}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant="primary" disabled={pending || code.replace(/\s/g, "").length < 6}>
          {pending ? "Checking…" : "Turn on"}
        </Button>
        <Button variant="ghost" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function RecoveryCodes({ email, heading, codes, onDone }: { email: string; heading: string; codes: string[]; onDone: () => void }) {
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  const [saved, setSaved] = useState(false);
  const list = codes.join("\n");

  async function copy() {
    try {
      await navigator.clipboard.writeText(list);
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
  }

  function download() {
    const file = new Blob([`D2C Growth recovery codes for ${email}\nEach code works once. Keep them somewhere safe.\n\n${list}\n`], { type: "text/plain" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = "d2c-growth-recovery-codes.txt";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <div className={CARD}>
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{heading}</h1>
        <p className="mt-1 text-sm text-ink-2">
          Save these recovery codes now. If you lose your phone, each one signs you in once. They are shown only this time and can&apos;t be looked up later.
        </p>
      </div>

      <ul aria-label="Recovery codes" className="grid grid-cols-2 gap-2 rounded-md border border-line bg-page p-3 font-mono text-sm tracking-wide">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={copy}>
          {copied === "copied" ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
          {copied === "copied" ? "Copied" : "Copy"}
        </Button>
        <Button size="sm" onClick={download}>
          <Download size={14} aria-hidden />
          Download
        </Button>
      </div>
      {copied === "failed" && <p className="text-xs text-ink-2">Couldn&apos;t copy automatically. Select the codes and copy them by hand.</p>}

      <label className="flex items-start gap-2.5 text-sm">
        <input type="checkbox" checked={saved} onChange={(event) => setSaved(event.target.checked)} className="mt-0.5 size-4 accent-[var(--accent)]" />
        I&apos;ve saved these codes somewhere safe.
      </label>
      <Button variant="primary" disabled={!saved} onClick={onDone}>
        Done
      </Button>
    </div>
  );
}

function ConfirmStep({ purpose, onCancel, onDone }: { purpose: "disable" | "regenerate"; onCancel: () => void; onDone: (codes: string[] | null) => void }) {
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const disabling = purpose === "disable";

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    startTransition(async () => {
      const form = new FormData();
      form.set("password", password);
      form.set("code", code);
      if (disabling) {
        const result = await disableTwoStepAction(form);
        if (result.ok) onDone(null);
        else setError(result.error);
      } else {
        const result = await regenerateRecoveryCodesAction(form);
        if (result.ok) onDone(result.data.recoveryCodes);
        else setError(result.error);
      }
    });
  }

  return (
    <form onSubmit={submit} className={CARD} aria-labelledby="confirm-title">
      <div>
        <h1 id="confirm-title" className="text-xl font-semibold tracking-tight">
          {disabling ? "Turn off two-step sign-in" : "Get new recovery codes"}
        </h1>
        <p className="mt-1 text-sm text-ink-2">
          {disabling
            ? "Your account will go back to signing in with just a password."
            : "The codes you have now will stop working and a new set will be shown."}{" "}
          Confirm it&apos;s you first.
        </p>
      </div>
      <Field label="Password">
        <input type="password" required autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} className={FIELD} />
      </Field>
      <Field label="Code from your app (or a recovery code)">
        <input
          required
          autoComplete="one-time-code"
          spellCheck={false}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          className={`${FIELD} font-mono tracking-widest`}
        />
      </Field>
      {error && <Notice tone="error">{error}</Notice>}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" variant={disabling ? "danger" : "primary"} disabled={pending || password === "" || code.trim() === ""}>
          {pending ? "Checking…" : disabling ? "Turn off" : "Get new codes"}
        </Button>
        <Button variant="ghost" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium">
      {label}
      {children}
    </label>
  );
}
