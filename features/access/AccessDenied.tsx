import { Lock } from "lucide-react";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";

/** What a screen shows instead of its content when the signed-in person's role doesn't include it. */
export function AccessDenied({ description }: { description?: string }) {
  return (
    <EmptyState
      icon={Lock}
      title="You don't have access to this screen"
      description={description ?? "Your role doesn't include it. If you need it, ask someone who manages accounts."}
      action={
        <Link href="/" className={buttonClasses("secondary")}>
          Back to the Overview
        </Link>
      }
    />
  );
}
