// Files a browser fetches without being signed in, because it reads them before (or without) a sign-in: the app's description
// and icons for "install as an app", the service worker, the page it shows when the server is off, and the card Shopify shows inside its admin (/embed, no business data). They hold nothing of the
// business. Everything else outside the sign-in screens sends a signed-out visitor to sign in (see proxy.ts).

const OPEN_FILES = new Set(["/manifest.webmanifest", "/sw.js", "/offline.html", "/embed"]);

export function isOpenFile(pathname: string): boolean {
  return OPEN_FILES.has(pathname) || pathname.startsWith("/icons/");
}
