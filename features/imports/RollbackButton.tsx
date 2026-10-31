"use client";

import { TriangleAlert, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { importApi } from "./client";

/** Undoes a completed import from the history table, then refreshes the table. */
export function RollbackButton({ importId, fileName }: { importId: string; fileName: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [problem, setProblem] = useState<string | null>(null);

  async function rollback() {
    setProblem(null);
    try {
      await importApi.rollback(importId);
      startTransition(() => router.refresh());
    } catch (caught) {
      setProblem(caught instanceof Error ? caught.message : "The roll back failed.");
    }
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <ConfirmButton variant="ghost" size="sm" confirmLabel="Yes, roll back" disabled={pending} onConfirm={rollback}>
        <Undo2 size={14} aria-hidden />
        Roll back
        <span className="sr-only"> {fileName}</span>
      </ConfirmButton>
      {problem && (
        <span role="alert" className="flex items-start gap-1.5 text-xs text-ink-2">
          <TriangleAlert size={14} aria-hidden className="mt-px shrink-0 text-warning" />
          {problem}
        </span>
      )}
    </span>
  );
}
