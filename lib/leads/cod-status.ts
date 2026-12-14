// What a buyer can say when called to confirm a cash-on-delivery order. Pure, so the form can use it without the database.
export const CONFIRM_OUTCOMES = ["confirmed", "prepaid_agreed", "wants_cancel", "no_answer", "callback", "wrong_number"] as const;
export type ConfirmOutcome = (typeof CONFIRM_OUTCOMES)[number];
export const OUTCOME_LABEL: Record<ConfirmOutcome, string> = {
  confirmed: "Confirmed, ship it",
  prepaid_agreed: "Agreed to pay online",
  wants_cancel: "Wants to cancel",
  no_answer: "No answer",
  callback: "Call back later",
  wrong_number: "Wrong number",
};
export const isOutcome = (v: unknown): v is ConfirmOutcome => typeof v === "string" && (CONFIRM_OUTCOMES as readonly string[]).includes(v);
