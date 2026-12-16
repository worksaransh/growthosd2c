import { FileQuestion } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/ui/EmptyState";

export default function NotFound() {
  return (
    <EmptyState
      icon={FileQuestion}
      title="Page not found"
      description="That address doesn't match any screen in the dashboard."
      action={
        <Link
          href="/"
          className="inline-flex h-9 items-center rounded-md bg-ink px-3.5 text-sm font-medium text-page hover:opacity-90"
        >
          Back to Overview
        </Link>
      }
    />
  );
}
