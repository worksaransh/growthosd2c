// A saved view is a screen plus the way it was set up (date range, comparison, tab): the part of the address after "?". Kept in this
// browser only, per brand, so nothing about it is stored on the server. Pure, so the rules are tested without a browser.
export type SavedView = { id: string; name: string; path: string; search: string };

export const MAX_VIEWS = 30;
export const MAX_NAME = 40;

export function storageKey(brandId: string): string {
  return `d2c.views.${brandId}`;
}

/** Reads what was stored, dropping anything that isn't a well-formed view, so a hand-edited or old value can't break the menu. */
export function parseViews(raw: string | null): SavedView[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value
      .filter((v): v is SavedView => !!v && typeof v === "object" && typeof (v as SavedView).id === "string" && typeof (v as SavedView).name === "string" && typeof (v as SavedView).path === "string" && typeof (v as SavedView).search === "string")
      .filter((v) => v.path.startsWith("/") && !v.path.startsWith("//") && !v.search.includes("#"))
      .slice(0, MAX_VIEWS);
  } catch {
    return [];
  }
}

export function addView(views: SavedView[], input: { name: string; path: string; search: string }, id: string): { views: SavedView[]; error?: string } {
  const name = input.name.trim().slice(0, MAX_NAME);
  if (!name) return { views, error: "Give the view a name." };
  if (views.some((v) => v.path === input.path && v.name.toLowerCase() === name.toLowerCase())) return { views, error: "This screen already has a view with that name." };
  if (views.length >= MAX_VIEWS) return { views, error: `You can keep up to ${MAX_VIEWS} views. Remove one first.` };
  const search = input.search.replace(/^\?/, "");
  return { views: [...views, { id, name, path: input.path, search }] };
}

export const removeView = (views: SavedView[], id: string): SavedView[] => views.filter((v) => v.id !== id);

export const viewHref = (view: SavedView): string => (view.search ? `${view.path}?${view.search}` : view.path);
