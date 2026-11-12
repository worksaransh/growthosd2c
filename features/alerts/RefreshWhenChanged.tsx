"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * The count beside Alerts in the sidebar belongs to the layout, which is drawn before this screen has checked the alerts. When the
 * check has just opened, reworded or closed one, the layout is drawn again so the count agrees with the list. The second time round
 * nothing changes, so it stops there.
 */
export function RefreshWhenChanged({ changed }: { changed: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (changed) router.refresh();
  }, [changed, router]);
  return null;
}
