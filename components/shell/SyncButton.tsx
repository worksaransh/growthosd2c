"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { syncAllAction } from "@/app/(app)/settings/actions";
import { buttonClasses } from "@/components/ui/Button";

/**
 * The "Sync" button in the status strip, on every screen. It reloads the page from what has arrived (live Proship events land
 * in the database as they happen, so this shows them at once). Someone who may manage connections also asks every connected
 * platform (Shopify, Meta, Google, GA4 and the rest) to be read again now; the background importer starts within a minute and
 * the page can be reloaded again after that.
 */
export function SyncButton({
  canSync,
  variant = "strip",
}: {
  canSync: boolean;
  variant?: "strip" | "page";
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [note, setNote] = useState("");

  function sync() {
    setNote("");
    startTransition(async () => {
      if (canSync) {
        const result = await syncAllAction();
        setNote(
          !result.ok
            ? result.error
            : result.data.queued > 0
              ? `Asked ${result.data.queued} connection${result.data.queued === 1 ? "" : "s"} to read again; new data appears within a minute.`
              : "Reloaded. Nothing new to ask for: connections are already being read.",
        );
      } else {
        setNote("Reloaded with the latest data.");
      }
      router.refresh();
    });
  }

  if (variant === "page") {
    return (
      <>
        <button
          type="button"
          onClick={sync}
          disabled={pending}
          title={note || "Reload with the latest data"}
          className={buttonClasses("secondary")}
        >
          <RefreshCw
            aria-hidden
            size={16}
            className={pending ? "animate-spin" : ""}
          />
          {pending ? "Syncing�" : "Sync"}
        </button>
        <span role="status" className="sr-only">
          {note}
        </span>
      </>
    );
  }

  return (
    <div className="flex shrink-0 items-center gap-2">
      <span
        role="status"
        className="max-w-[16rem] truncate text-muted"
        title={note}
      >
        {note}
      </span>
      <button
        type="button"
        onClick={sync}
        disabled={pending}
        className="inline-flex items-center gap-1.5 rounded-md border border-line px-2 py-1 text-ink-2 hover:bg-page hover:text-ink disabled:opacity-60"
      >
        <RefreshCw
          aria-hidden
          className={`size-3.5 ${pending ? "animate-spin" : ""}`}
        />
        {pending ? "Syncing…" : "Sync"}
      </button>
    </div>
  );
}
