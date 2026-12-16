// "From when does this cost apply?", the choice the cost forms offer, and the date it turns into.
import { COST_BASELINE } from "./types";

export type FromMode = "start" | "today" | "date";

export type FromChoice = { mode: FromMode; date: string };

export const FROM_MODE_LABEL: Record<FromMode, string> = {
  start: "From the start (all orders, however old)",
  today: "From today (the cost has changed)",
  date: "From a date I choose",
};

/** The day the choice means. A date left empty falls back to today, so the form never sends nothing. */
export function resolveFrom(choice: FromChoice, today: string): string {
  if (choice.mode === "start") return COST_BASELINE;
  if (choice.mode === "today") return today;
  return choice.date || today;
}
