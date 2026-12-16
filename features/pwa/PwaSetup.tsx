"use client";

import { useEffect } from "react";
import { listenForInstall } from "@/lib/pwa/install";

// The browser sends its install offer once, soon after the page loads: listen from the moment this file is loaded,
// not from the first render.
listenForInstall();

/**
 * On every page. Registers the small service worker that gives the installed app a friendly "not running" page when the
 * server on this computer is off (see public/sw.js). It stores no pages and no figures, so nothing of the business is kept
 * in the browser by it.
 */
export function PwaSetup() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
      // The app works the same without it; only the "not running" page is lost.
    });
  }, []);
  return null;
}
