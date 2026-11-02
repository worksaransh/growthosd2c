import { signOutAction } from "@/app/(app)/actions";
import { Button } from "@/components/ui/Button";

/** Where someone lands when their cookie is still valid but the account isn't: it is turned off now, or was turned off or re-passworded since they signed in. */
export default async function SessionEndedPage(props: PageProps<"/session-ended">) {
  const { reason } = await props.searchParams;
  const disabled = reason === "disabled";

  return (
    <div className="w-full max-w-sm space-y-4 rounded-lg border border-line bg-surface p-6">
      <h1 className="text-xl font-semibold tracking-tight">{disabled ? "This account is turned off" : "Please sign in again"}</h1>
      <p className="text-sm text-ink-2">
        {disabled
          ? "Someone who manages accounts has disabled it. If that's a mistake, ask them to enable it again."
          : "This account's password was changed, or it was turned off and back on, so earlier sign-ins no longer work."}
      </p>
      <form action={signOutAction}>
        <Button type="submit" variant="primary">
          Go to sign in
        </Button>
      </form>
    </div>
  );
}
