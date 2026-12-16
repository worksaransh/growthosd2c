// Which brand a request is for. A person can belong to several brands (businesses): they pick one, the pick is remembered in a cookie, and
// everything the app shows for that request is that brand's. The cookie is only a preference: it is checked against the person's memberships
// on every request, so a made-up or out-of-date value changes nothing.
//
// Pure, so it can be tested without a database or a browser.

export const BRAND_COOKIE = "d2c_brand";

export type BrandRef = { id: string; name: string };

/**
 * The brand to use: the one the person last picked, if they still belong to it; otherwise the brand their account was made in; otherwise the
 * first they belong to. Null when they belong to none (they can't open anything).
 */
export function pickActiveBrand(brands: readonly BrandRef[], preferred: string | null | undefined, home: string): BrandRef | null {
  if (brands.length === 0) return null;
  return brands.find((brand) => brand.id === preferred) ?? brands.find((brand) => brand.id === home) ?? brands[0];
}

/** The roles visible inside one brand: the built-in ones (no brand) and that brand's own custom roles. */
export const rolesOfBrand = (businessId: string) => ({ OR: [{ businessId: null }, { businessId }] });

const CHIPS = ["accent", "good", "warning", "serious", "critical", "ink"] as const;
export type BrandChip = (typeof CHIPS)[number];

/** A colour for a brand's chip, the same every time for the same brand, so people learn to tell their brands apart at a glance. */
export function brandChip(brandId: string): BrandChip {
  let hash = 0;
  for (const character of brandId) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return CHIPS[hash % CHIPS.length];
}

/** Up to two letters for a brand's chip: the first letters of its first two words, or the first two letters of a single word. */
export function brandInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const letters = words.length === 1 ? [...words[0]].slice(0, 2) : [[...words[0]][0], [...words[1]][0]];
  return letters.join("").toUpperCase();
}
