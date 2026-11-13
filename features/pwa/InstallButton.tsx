"use client";

import { Download, MonitorSmartphone } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { browserKind, installApp, installSteps } from "@/lib/pwa/install";
import { useInstallStatus } from "./useInstall";

/**
 * The "install as an app" control. One click where the browser allows it (Chrome and Edge); otherwise the steps for this
 * browser's own menu. Shows nothing once the app is installed, so it never offers what is already done.
 */
export function InstallButton({ className = "" }: { className?: string }) {
  const status = useInstallStatus();
  const [asked, setAsked] = useState(false);

  if (status === "unknown" || status === "installed") return null;

  async function install() {
    const result = await installApp();
    if (result === "unavailable") setAsked(true); // no install window to show: fall back to the steps
  }

  return (
    <div className={className}>
      <Button variant="primary" onClick={install}>
        <Download size={16} aria-hidden />
        Install as an app
      </Button>
      {(status === "manual" || asked) && (
        <div className="mt-3">
          <Notice tone="info" title="Use the browser menu">
            {installSteps(browserKind(typeof navigator === "undefined" ? "" : navigator.userAgent))}
          </Notice>
        </div>
      )}
    </div>
  );
}

/** A quiet link for the corner of a page (the sign-in screen), shown only while the app can be installed with one click. */
export function InstallLink() {
  const status = useInstallStatus();
  if (status !== "ready") return null;
  return (
    <button
      type="button"
      onClick={() => void installApp()}
      className="inline-flex items-center gap-1.5 text-sm text-ink-2 underline-offset-4 hover:text-ink hover:underline"
    >
      <MonitorSmartphone size={14} aria-hidden />
      Install as an app on this computer
    </button>
  );
}
