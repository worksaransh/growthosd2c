"use client";

import { KeyRound, LogOut, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { Popover } from "@/components/ui/Popover";

type Props = { email: string; roles: string[]; signOutAction: () => Promise<void> };

const ITEM = "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-wash";

export function AccountMenu({ email, roles, signOutAction }: Props) {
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
      {(close) => (
        <div>
          <p className="truncate px-2 pt-1.5 text-sm text-ink-2" title={email}>
            {email}
          </p>
          <p className="truncate px-2 pb-1.5 text-xs text-muted" title={roles.join(", ")}>
            {roles.length > 0 ? roles.join(", ") : "No roles yet"}
          </p>
          <Link href="/account/password" onClick={close} className={ITEM}>
            <KeyRound size={16} aria-hidden className="text-ink-2" />
            Change password
          </Link>
          <Link href="/account/two-step" onClick={close} className={ITEM}>
            <ShieldCheck size={16} aria-hidden className="text-ink-2" />
            Two-step sign-in
          </Link>
          <form action={signOutAction}>
            <button type="submit" className={ITEM}>
              <LogOut size={16} aria-hidden className="text-ink-2" />
              Sign out
            </button>
          </form>
        </div>
      )}
    </Popover>
  );
}
