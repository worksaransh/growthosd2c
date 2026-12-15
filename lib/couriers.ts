// The courier platforms a brand's parcels can come from. Every one of them feeds the same shipments model, through the same importer, so the screens that
// read shipments (Operations, Reconciliation, the Overview) never ask which courier it was: they ask whether ANY courier has delivered parcels in.
// Pure and browser-safe.

export const COURIER_SOURCES = ["prozo", "shiprocket", "delhivery"] as const;
export type CourierSource = (typeof COURIER_SOURCES)[number];

export const isCourierSource = (value: unknown): value is CourierSource => typeof value === "string" && (COURIER_SOURCES as readonly string[]).includes(value);

export const COURIER_LABELS: Record<CourierSource, string> = { prozo: "Prozo", shiprocket: "Shiprocket", delhivery: "Delhivery" };
