"use client";

import { DatabaseBackup } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { backUpNowAction } from "@/app/(app)/settings/backups/actions";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";

/** "Back up now": makes the copy, restores it into a scratch database to prove it works, and says how it went. Takes up to a minute. */
export function BackUpNow() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  function start() {
    setResult(null);
    startTransition(async () => {
      const answer = await backUpNowAction();
      setResult(answer.ok ? { ok: true, text: answer.data.message } : { ok: false, text: answer.error });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div>
        <Button variant="primary" onClick={start} disabled={pending}>
          <DatabaseBackup size={16} aria-hidden />
          {pending ? "Backing up and checking the copy…" : "Back up now"}
        </Button>
      </div>
      {result && (
        <Notice tone={result.ok ? "success" : "error"} live>
          {result.text}
        </Notice>
      )}
    </div>
  );
}
