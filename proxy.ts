import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { isOpenFile } from "@/lib/access/open-paths";

// The screens a signed-out visitor may see. Everything else sends them to sign in.
const SIGNED_OUT_PATHS = new Set(["/login", "/forgot-password"]);

// The host of the public address (a tunnel) set in PUBLIC_BASE_URL. Through that address only the webhook path is served: the rest of the app,
// sign-in included, answers "not found", so the tunnel opens nothing but what Prozo and Proship need.
const publicHost = (() => {
  try {
    return new URL(process.env.PUBLIC_BASE_URL ?? "").host.toLowerCase();
  } catch {
    return null;
  }
})();

export default auth((req) => {
  const host = (req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "").toLowerCase();
  if (publicHost && host === publicHost) {
    return req.nextUrl.pathname.startsWith("/api/webhooks/") ? NextResponse.next() : new NextResponse("Not found", { status: 404 });
  }
  // The api routes check who is calling themselves (and the health check is open); the sign-in redirect below is for pages.
  if (req.nextUrl.pathname.startsWith("/api/")) return;
  // The app's description, icons and service worker are read by the browser without a sign-in (see open-paths.ts).
  if (isOpenFile(req.nextUrl.pathname)) return;

  const isLoggedIn = !!req.auth;
  const isSignedOutScreen = SIGNED_OUT_PATHS.has(req.nextUrl.pathname);

  if (!isLoggedIn && !isSignedOutScreen) {
    return NextResponse.redirect(new URL("/login", req.nextUrl));
  }

  if (isLoggedIn && isSignedOutScreen) {
    return NextResponse.redirect(new URL("/", req.nextUrl));
  }
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
