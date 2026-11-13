// Installing the app as a program of its own (a "progressive web app"): its own window, its own icon on the taskbar and
// Start menu, no browser tabs. Chrome and Edge offer this through a `beforeinstallprompt` event, which this module keeps
// until a button asks for it. Other browsers have no such event, so for them the person is told the steps instead.
//
// Nothing here runs on the server: every function that touches the browser checks for `window` first.

export type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

/**
 * - `unknown`: the server render, or before this browser has been asked (show nothing yet).
 * - `installed`: already running as the installed app, or it has just been installed.
 * - `ready`: the browser will show its own install window when asked.
 * - `manual`: the browser gave no install window (not offered by it, or not yet): the person follows the steps.
 */
export type InstallStatus = "unknown" | "installed" | "ready" | "manual";

export type BrowserKind = "chrome" | "edge" | "firefox" | "safari" | "other";

export function browserKind(userAgent: string): BrowserKind {
  if (/Edg(e|A|iOS)?\//.test(userAgent)) return "edge";
  if (/Firefox\/|FxiOS\//.test(userAgent)) return "firefox";
  if (/OPR\/|Opera|SamsungBrowser|UCBrowser/.test(userAgent)) return "other";
  if (/Chrome\/|CriOS\//.test(userAgent)) return "chrome";
  if (/Safari\//.test(userAgent)) return "safari";
  return "other";
}

/** What to do by hand, in the words of the browser's own menus. */
export function installSteps(kind: BrowserKind): string {
  switch (kind) {
    case "chrome":
      return "In Chrome, open the menu (the three dots at the top right), choose Cast, save and share, then Install page as app.";
    case "edge":
      return "In Edge, open the menu (the three dots at the top right), choose Apps, then Install this site as an app.";
    case "safari":
      return "In Safari, choose File, then Add to Dock (on an iPhone or iPad: Share, then Add to Home Screen).";
    case "firefox":
      return "Firefox on a computer can't install web apps. Open this page in Chrome or Edge to install it.";
    default:
      return "Open this page in Chrome or Edge, then use the browser menu to install it as an app.";
  }
}

export function isInstalledDisplay(): boolean {
  if (typeof window === "undefined") return false;
  const standalone = typeof window.matchMedia === "function" && window.matchMedia("(display-mode: standalone)").matches;
  // iPhones and iPads report an installed web app through this older flag instead.
  return standalone || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

let deferred: InstallPromptEvent | null = null;
let justInstalled = false;
let listening = false;
const watchers = new Set<() => void>();

const tell = () => watchers.forEach((watcher) => watcher());

/** Starts keeping the browser's install offer. Safe to call more than once; call it as early as possible, because the event fires once. */
export function listenForInstall(): void {
  if (listening || typeof window === "undefined") return;
  listening = true;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault(); // keep it for our own button instead of the browser's automatic mini-bar
    deferred = event as InstallPromptEvent;
    tell();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    justInstalled = true;
    tell();
  });
}

export function subscribeToInstall(watcher: () => void): () => void {
  watchers.add(watcher);
  return () => {
    watchers.delete(watcher);
  };
}

export function installStatus(): InstallStatus {
  if (typeof window === "undefined") return "unknown";
  if (justInstalled || isInstalledDisplay()) return "installed";
  return deferred ? "ready" : "manual";
}

/** Shows the browser's install window. `unavailable` means there was none to show (see `manual`). */
export async function installApp(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const offer = deferred;
  if (!offer) return "unavailable";
  // An offer can be shown once, whatever the answer; after a "no" the browser sends a fresh one later, and until then the steps are shown.
  deferred = null;
  tell();
  await offer.prompt();
  const { outcome } = await offer.userChoice;
  return outcome;
}
