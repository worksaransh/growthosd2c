"use client";

import { Bell, CircleAlert, Info } from "lucide-react";
import Link from "next/link";
import { Popover } from "@/components/ui/Popover";

export type Notice = { id: string; severity: string; message: string; about: string | null; whenText: string };

/** The open alerts at a glance: how many, the worst few, and a way to the full list. Nothing here is new data; it is the Alerts screen, closer. */
export function NotificationsBell({ total, items }: { total: number; items: Notice[] }) {
  return (
    <Popover
      align="right"
      panelClassName="w-80 p-2"
      buttonClassName="relative flex size-9 items-center justify-center rounded-full border border-line bg-surface hover:bg-wash"
      label={
        <>
          <Bell size={16} aria-hidden />
          {total > 0 && <span aria-hidden className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-accent px-1 text-center text-[10px] font-semibold leading-4 text-on-accent">{total > 99 ? "99+" : total}</span>}
          <span className="sr-only">Notifications: {total === 0 ? "nothing open" : `${total} open alert${total === 1 ? "" : "s"}`}</span>
        </>
      }
    >
      {(close) => (
        <div className="flex flex-col gap-1">
          {items.length === 0 ? (
            <p className="px-2 py-3 text-sm text-ink-2">No open alerts. Everything is inside its limits.</p>
          ) : (
            <ul className="flex flex-col">
              {items.map((item) => {
                const Icon = item.severity === "critical" || item.severity === "warning" ? CircleAlert : Info;
                return (
                  <li key={item.id}>
                    <Link href="/alerts" onClick={close} className="flex items-start gap-2.5 rounded-md px-2 py-2 hover:bg-wash">
                      <Icon size={16} aria-hidden className={`mt-0.5 shrink-0 ${item.severity === "critical" ? "text-critical" : item.severity === "warning" ? "text-warning" : "text-ink-2"}`} />
                      <span className="min-w-0">
                        <span className="block text-sm">{item.message}</span>
                        <span className="block text-xs text-muted">{item.about ? `${item.about} · ` : ""}since {item.whenText}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          <Link href="/alerts" onClick={close} className="rounded-md px-2 py-2 text-sm font-medium underline underline-offset-2 hover:bg-wash">
            {total > items.length ? `See all ${total} alerts` : "Open Alerts"}
          </Link>
        </div>
      )}
    </Popover>
  );
}
