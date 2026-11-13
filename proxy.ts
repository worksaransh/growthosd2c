import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { isOpenFile } from "@/lib/access/open-paths";

// The screens a signed-out visitor may see. Everything else sends them to sign in.
const SIGNED_OUT_PATHS = new Set(["/login", "/forgot-password"]);

export default auth((req) => {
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
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
