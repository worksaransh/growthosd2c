// What may be saved as the business's name, time zone and financial-year start. Pure, so the form and the server both use it.
export type BusinessInput = { name: unknown; timezone: unknown; financialYearStart: unknown };
export type CleanBusiness = { name: string; timezone: string; financialYearStart: number };
export type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

export const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] as const;

// The runtime lists time zones by their canonical names, and for a few widely used ones that is the older spelling (it knows
// "Asia/Calcutta" but not "Asia/Kolkata", the name this app has always used). These modern spellings are accepted as well.
const MODERN_SPELLINGS = ["Asia/Kolkata", "Asia/Kathmandu", "Asia/Ho_Chi_Minh", "Asia/Yangon", "Europe/Kyiv"];

function accepted(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

let cache: string[] | null = null;

/** Every time zone the business may choose: the runtime's list, UTC, and the modern spellings above. One spelling per zone is stored, so every screen reads the same name. */
export function knownTimeZones(): string[] {
  if (cache === null) {
    const zones = new Set(Intl.supportedValuesOf("timeZone"));
    for (const zone of ["UTC", ...MODERN_SPELLINGS]) if (accepted(zone)) zones.add(zone);
    cache = [...zones].sort((a, b) => a.localeCompare(b));
  }
  return cache;
}

export function isKnownTimeZone(value: string): boolean {
  return knownTimeZones().includes(value);
}

const hasControlCharacters = (text: string): boolean => [...text].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127);

export function checkBusinessInput(input: BusinessInput): Checked<CleanBusiness> {
  if (typeof input.name !== "string") return { ok: false, error: "Enter the business's name." };
  const name = input.name.trim().replace(/\s+/g, " ");
  if (name.length < 2) return { ok: false, error: "The business's name needs at least two characters." };
  if (name.length > 80) return { ok: false, error: "Keep the name to 80 characters or fewer." };
  if (hasControlCharacters(name)) return { ok: false, error: "The name has characters that can't be saved." };

  if (typeof input.timezone !== "string" || !isKnownTimeZone(input.timezone)) return { ok: false, error: "Choose a time zone from the list." };

  const month = typeof input.financialYearStart === "string" ? Number(input.financialYearStart) : input.financialYearStart;
  if (typeof month !== "number" || !Number.isInteger(month) || month < 1 || month > 12) return { ok: false, error: "Choose the month your financial year starts." };

  return { ok: true, value: { name, timezone: input.timezone, financialYearStart: month } };
}
