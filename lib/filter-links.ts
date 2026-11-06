import { FILTER_KEYS } from "./date-range";
import { findModule, hidesFilters } from "./nav";

/**
 * Carries the active date-range and comparison filters onto a link, so they persist as you move
 * between screens. Screens the filters don't apply to (Settings, Import Center, anything not built yet) are left alone.
 */
export function hrefWithFilters(path: string, params: URLSearchParams): string {
  const target = findModule(path);
  if (target && hidesFilters(target)) return path;

  const carried = new URLSearchParams();
  for (const key of FILTER_KEYS) {
    const value = params.get(key);
    if (value) carried.set(key, value);
  }
  const query = carried.toString();
  return query ? `${path}?${query}` : path;
}
