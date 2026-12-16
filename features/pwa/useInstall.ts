"use client";

import { useSyncExternalStore } from "react";
import { installStatus, subscribeToInstall, type InstallStatus } from "@/lib/pwa/install";

const serverStatus = (): InstallStatus => "unknown";

/** Whether the app is installed here, can be installed with one click, or needs the browser menu. `unknown` until the page is in the browser. */
export function useInstallStatus(): InstallStatus {
  return useSyncExternalStore(subscribeToInstall, installStatus, serverStatus);
}
