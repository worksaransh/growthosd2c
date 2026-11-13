import Link from "next/link";
import { Notice } from "@/components/ui/Notice";

/** Shown on every screen to an account that signs in with a password alone, until it turns on the authenticator-app code. */
export function TwoStepNudge() {
  return (
    <div className="mb-4">
      <Notice tone="info" title="Add a code from your phone to your sign-in">
        Two-step sign-in is off for your account. Turn it on and every sign-in will also ask for the 6-digit code an authenticator app shows, so a
        password alone is never enough to get in.{" "}
        <Link href="/account/two-step" className="underline underline-offset-2">
          Turn on two-step sign-in
        </Link>
      </Notice>
    </div>
  );
}
