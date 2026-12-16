"use client";

import { ShieldCheck } from "lucide-react";
import { useState, useTransition } from "react";
import { setTwoStepRequiredAction } from "@/app/(app)/settings/actions";
import { Button } from "@/components/ui/Button";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { formatInteger } from "@/lib/format";

type Props = { required: boolean; withTwoStep: number; active: number; canChange: boolean };

/** Whether everyone has to use an authenticator app, for Owners to change and everyone who manages accounts to see. */
export function TwoStepPolicy({ required, withTwoStep, active, canChange }: Props) {
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function change(next: boolean) {
    setProblem(null);
    startTransition(async () => {
      const result = await setTwoStepRequiredAction(next);
      if (!result.ok) setProblem(result.error);
    });
  }

  return (
    <section aria-labelledby="two-step-policy" className="mt-3 flex flex-col gap-3 rounded-lg border border-line bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-line-strong text-ink-2">
          <ShieldCheck size={18} className={required ? "text-good" : undefined} />
        </span>
        <div>
          <h2 id="two-step-policy" className="text-sm font-medium">
            Two-step sign-in is {required ? "required for everyone" : "optional"}
          </h2>
          <p className="mt-0.5 text-sm text-ink-2">
            {formatInteger(withTwoStep)} of {formatInteger(active)} active account{active === 1 ? "" : "s"} use an authenticator app.
            {required ? " Anyone without it is sent to set it up before they can use the app." : " Each person can turn it on from the account menu."}
          </p>
          {!canChange && <p className="mt-0.5 text-xs text-muted">Only an Owner can change this.</p>}
          {problem && (
            <p role="alert" className="mt-1 text-sm text-ink">
              {problem}
            </p>
          )}
        </div>
      </div>
      {canChange &&
        (required ? (
          <Button onClick={() => change(false)} disabled={pending}>
            Make optional
          </Button>
        ) : (
          <ConfirmButton confirmLabel="Yes, require it" cancelLabel="Not now" onConfirm={() => change(true)} disabled={pending}>
            Require for everyone
          </ConfirmButton>
        ))}
    </section>
  );
}
