import { NextResponse } from "next/server";
import { auth } from "@/auth";

// The screens a signed-out visitor may see. Everything else sends them to sign in.
const SIGNED_OUT_PATHS = new Set(["/login", "/forgot-password"]);

export default auth((req) => {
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
