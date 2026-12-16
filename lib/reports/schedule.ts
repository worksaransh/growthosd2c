// When a scheduled report is sent and which dates it covers. Pure. The "slot" is the day a send belongs to: today for a daily report, the latest Monday for a
// weekly one, the 1st for a monthly one. A slot is sent once, from the hour chosen (in the brand's time zone), and a missed one is sent as soon as the app is running.
import { addDays, addMonths, endOfMonth, startOfMonth, type DateRange } from "@/lib/date-range";

export const FREQUENCIES = ["daily", "weekly", "monthly"] as const;
export type Frequency = (typeof FREQUENCIES)[number];
export const FREQUENCY_LABEL: Record<Frequency, string> = { daily: "Every day: yesterday", weekly: "Every Monday: the last 7 days", monthly: "On the 1st: last month" };
export const isFrequency = (v: unknown): v is Frequency => typeof v === "string" && (FREQUENCIES as readonly string[]).includes(v);

const dayOfWeek = (day: string): number => new Date(`${day}T00:00:00Z`).getUTCDay(); // 0 = Sunday

/** The latest send day on or before `today`. */
export function slotOf(frequency: Frequency, today: string): string {
  if (frequency === "daily") return today;
  if (frequency === "monthly") return startOfMonth(today);
  const back = (dayOfWeek(today) + 6) % 7; // days since Monday
  return addDays(today, -back);
}

/** The dates a report sent in this slot covers: always complete days, never today. */
export function periodOf(frequency: Frequency, slot: string): DateRange {
  if (frequency === "daily") return { from: addDays(slot, -1), to: addDays(slot, -1) };
  if (frequency === "weekly") return { from: addDays(slot, -7), to: addDays(slot, -1) };
  const start = addMonths(startOfMonth(slot), -1);
  return { from: start, to: endOfMonth(start) };
}

/** Whether the slot of `today` has not been handled yet and its hour has come (or its day has passed). */
export function isDue(s: { frequency: Frequency; sendHour: number; lastSlot: string | null }, today: string, hour: number): boolean {
  const slot = slotOf(s.frequency, today);
  if (slot === s.lastSlot) return false;
  return slot < today || hour >= s.sendHour;
}

/** The hour (0-23) in a time zone. */
export function hourIn(now: Date, timeZone: string): number {
  return Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone }).format(now));
}
