import { ArrowLeft, Smartphone, Terminal, UserRoundCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/features/auth/AuthShell";
import { ResetCommand } from "@/features/auth/ResetCommand";

export const metadata: Metadata = { title: "Reset your password · D2C Growth Command Center" };

/** Signed-out visitors land here from the sign-in page. There is no email service, so a reset goes through a person. */
export default function ForgotPasswordPage() {
  return (
    <AuthShell wide>
      <div className="space-y-6">
        <header>
          <Link href="/login" className="mb-5 inline-flex items-center gap-1.5 text-sm text-ink-2 hover:text-ink">
            <ArrowLeft size={14} aria-hidden />
            Back to sign in
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight">Reset your password</h1>
          <p className="mt-1.5 text-sm text-ink-2">
            Reset links by email aren&apos;t set up yet, so a reset goes through someone who can manage accounts.
          </p>
        </header>

        <section aria-labelledby="ask-title" className="rounded-lg border border-line bg-surface p-4">
          <div className="flex gap-3">
            <span aria-hidden className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md border border-line-strong text-ink-2">
              <UserRoundCheck size={16} />
            </span>
            <div className="min-w-0">
              <h2 id="ask-title" className="text-sm font-semibold">
                Ask an Owner or Admin
              </h2>
              <p className="mt-1 text-sm text-ink-2">
                They open <strong className="font-medium text-ink">Settings → Users</strong>, find your account and choose{" "}
                <strong className="font-medium text-ink">Reset password</strong>. You get a temporary password from them and choose your own the next time
                you sign in.
              </p>
            </div>
          </div>
        </section>

        <section aria-labelledby="phone-title" className="rounded-lg border border-line bg-surface p-4">
          <div className="flex gap-3">
            <span aria-hidden className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md border border-line-strong text-ink-2">
              <Smartphone size={16} />
            </span>
            <div className="min-w-0">
              <h2 id="phone-title" className="text-sm font-semibold">
                Lost your phone?
              </h2>
              <p className="mt-1 text-sm text-ink-2">
                If you sign in with an authenticator app, use one of the recovery codes you saved (choose{" "}
                <strong className="font-medium text-ink">Use a recovery code instead</strong> on the code step), or ask an Owner or Admin to choose{" "}
                <strong className="font-medium text-ink">Reset two-step</strong> on your account.
              </p>
            </div>
          </div>
        </section>

        <section aria-labelledby="terminal-title" className="rounded-lg border border-line bg-surface p-4">
          <div className="flex gap-3">
            <span aria-hidden className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md border border-line-strong text-ink-2">
              <Terminal size={16} />
            </span>
            <div className="min-w-0">
              <h2 id="terminal-title" className="text-sm font-semibold">
                The only Owner, or nobody else can sign in?
              </h2>
              <p className="mt-1 text-sm text-ink-2">
                On the computer that runs the app, open a terminal in the project folder and run this. It asks for the new password at a hidden prompt, so
                nobody else sees it.
              </p>
            </div>
          </div>
          <div className="mt-4">
            <ResetCommand />
          </div>
        </section>
      </div>
    </AuthShell>
  );
}
