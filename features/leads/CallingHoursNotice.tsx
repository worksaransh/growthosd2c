import { Notice } from "@/components/ui/Notice";
import { insideCallingHours } from "@/lib/leads/calling-hours";

/** Shown to callers outside 9 AM to 9 PM India time. Nothing here blocks the screen; it is a reminder of the rule. */
export function CallingHoursNotice() {
  if (insideCallingHours(new Date())) return null;
  return (
    <Notice tone="warning" title="Outside calling hours">
      Commercial calls are only allowed between 9 AM and 9 PM India time. Wait until 9 AM to call these numbers, and never call someone marked &ldquo;Do not call again&rdquo;.
    </Notice>
  );
}
