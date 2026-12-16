// Prozo and Proship name a courier service as one string: "Xpressbees_FWD_AIR_REG" is the courier company (Xpressbees), the direction (FWD: delivery to the
// buyer; RVP: a return pickup), the mode (AIR or SURFACE) and the service type (REG: regular). The reports store it whole, so comparing couriers
// meant comparing six spellings of three companies. This reads it apart. A name that doesn't follow the pattern is left whole as the company, never guessed at.

export type CourierService = { company: string; direction: "Forward" | "Return pickup" | null; mode: "Air" | "Surface" | null; service: string | null };

const DIRECTIONS: Record<string, CourierService["direction"]> = { FWD: "Forward", RVP: "Return pickup" };
const MODES: Record<string, CourierService["mode"]> = { AIR: "Air", SURFACE: "Surface" };

export function parseCourierService(raw: string | null | undefined): CourierService {
  const name = (raw ?? "").trim();
  const parts = name.split("_");
  const direction = parts.length >= 3 ? DIRECTIONS[parts[1].toUpperCase()] : undefined;
  const mode = parts.length >= 3 ? MODES[parts[2].toUpperCase()] : undefined;
  // Only a name with a known direction or mode is split; "Delhivery" or "Blue_Dart" stays as written.
  if (!direction && !mode) return { company: name, direction: null, mode: null, service: null };
  return { company: parts[0], direction: direction ?? null, mode: mode ?? null, service: parts.slice(3).join("_") || null };
}

/** The SQL that does the same split, so a whole period can be grouped without reading every parcel into the app. Fixed text, never built from a request. */
export const COMPANY_SQL = "CASE WHEN upper(split_part(courier, '_', 2)) IN ('FWD','RVP') OR upper(split_part(courier, '_', 3)) IN ('AIR','SURFACE') THEN split_part(courier, '_', 1) ELSE courier END";
export const MODE_SQL = "CASE upper(split_part(courier, '_', 3)) WHEN 'AIR' THEN 'Air' WHEN 'SURFACE' THEN 'Surface' ELSE NULL END";
