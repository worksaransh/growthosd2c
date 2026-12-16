// Where a call with a lead can stand. Pure, so screens and forms can use it without touching the database.
export const OPEN_STATUSES = ["new", "no_answer", "callback", "interested"] as const;
export const CLOSED_STATUSES = ["not_interested", "wrong_number", "do_not_call"] as const;
export const STATUSES = [...OPEN_STATUSES, ...CLOSED_STATUSES] as const;
export type LeadStatus = (typeof STATUSES)[number];
export const STATUS_LABEL: Record<LeadStatus, string> = { new: "Not called yet", no_answer: "No answer", callback: "Call back later", interested: "Interested", not_interested: "Not interested", wrong_number: "Wrong number", do_not_call: "Do not call again" };
export const isStatus = (v: unknown): v is LeadStatus => typeof v === "string" && (STATUSES as readonly string[]).includes(v);
