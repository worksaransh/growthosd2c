"use client";

import { MonitorSmartphone } from "lucide-react";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { InstallButton } from "./InstallButton";
import { useInstallStatus } from "./useInstall";

const CARD = "w-full max-w-md space-y-5 rounded-lg border border-line bg-surface p-6";

/** The "Install as an app" screen: what installing does, the button, and how the app is started so it is there whenever it is wanted. */
export function InstallPanel() {
  const status = useInstallStatus();
  return (
    <div className={CARD}>
      <div className="flex items-start gap-3">
        <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-line-strong text-ink-2">
          <MonitorSmartphone size={20} />
        </span>
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Install as an app</h1>
          <p className="mt-1 text-sm text-ink-2">
            The Command Center gets its own window and its own icon on the taskbar and Start menu. No browser tabs, no address to remember.
          </p>
        </div>
      </div>

      {status === "installed" ? (
        <Notice tone="success" title="This is the installed app">
          You&apos;re already using it as an app on this computer.
        </Notice>
      ) : (
        <InstallButton />
      )}

      <div className="space-y-2 text-sm text-ink-2">
        <h2 className="text-sm font-medium text-ink">Starting it whenever you want it</h2>
        <p>
          The app runs on this computer, together with its database. The <strong>D2C Command Center</strong> shortcut on your desktop starts both and
          opens the app&apos;s window. If you open the installed app while it is off, it says so and opens by itself once it is started.
        </p>
        <p>Nothing of the business is stored in the browser by installing it; the figures always come from this computer&apos;s database.</p>
      </div>

      <Link href="/" className={buttonClasses("secondary")}>
        Back to the dashboard
      </Link>
    </div>
  );
}
