"use client";

import { LogOut } from "lucide-react";
import { Popover } from "@/components/ui/Popover";

export function AccountMenu({ email, signOutAction }: { email: string; signOutAction: () => Promise<void> }) {
  return (
    <Popover
      align="right"
      panelClassName="w-64"
      buttonClassName="flex size-9 items-center justify-center rounded-full border border-line bg-surface text-sm font-medium hover:bg-wash"
      label={
        <>
          <span aria-hidden>{email.charAt(0).toUpperCase()}</span>
          <span className="sr-only">Account menu for {email}</span>
        </>
      }
    >
      {() => (
        <div>
          <p className="truncate px-2 py-1.5 text-sm text-ink-2" title={email}>
            {email}
          </p>
          <form action={signOutAction}>
            <button type="submit" className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-wash">
              <LogOut size={16} aria-hidden className="text-ink-2" />
              Sign out
            </button>
          </form>
        </div>
      )}
    </Popover>
  );
}
