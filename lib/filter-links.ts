import { FILTER_KEYS } from "./date-range";
import { findModule } from "./nav";

/**
 * Carries the active date-range and comparison filters onto a link, so they persist as you move
 * between screens. Screens the filters don't apply to (Settings, Import Center) are left alone.
 */
export function hrefWithFilters(path: string, params: URLSearchParams): string {
  if (findModule(path)?.noFilters) return path;

  const carried = new URLSearchParams();
  for (const key of FILTER_KEYS) {
    const value = params.get(key);
    if (value) carried.set(key, value);
  }
  const query = carried.toString();
  return query ? `${path}?${query}` : path;
}
