// Turns what Shopify records about a visit (its own source name, the kind of marketing it was, the campaign link's utm_source and utm_medium) into the
// channel a person would name: "Meta ads", "Google organic", "Email". Pure, so each rule can be read and tested. Anything it doesn't recognise keeps
// its own name instead of being forced into a bucket.

export type Visit = { source: string | null; sourceType: string | null; utmSource: string | null; utmMedium: string | null };

// "product_sync" is Meta's catalog (dynamic) ads and "partnership_ad" is a boosted creator post, so both are paid. A medium that is only a long number is
// an ad's own id, which Meta writes when its link tag was set up by hand.
const PAID_MEDIUM = /^(cpc|ppc|cpm|paid|paidsocial|paid[_ -]?social|social[_ -]?paid|paid[_ -]?search|display|ad|ads|retargeting|remarketing|product[_ -]?sync|partnership[_ -]?ad|\d{6,})$/;
// Meta writes the placement ("Instagram_Feed", "Facebook_Mobile_Reels") into utm_medium when the link tag uses its placement macro: always an ad.
const PLACEMENT = /^(facebook|instagram|messenger|audience[_ ]network|fb|ig)[_ ]/;
const PAID_TYPES = new Set(["AD", "RETARGETING"]);
const title = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function channelOf(visit: Visit): string {
  const source = (visit.utmSource ?? visit.source ?? "").trim().toLowerCase();
  const medium = (visit.utmMedium ?? "").trim().toLowerCase();
  const type = (visit.sourceType ?? "").trim().toUpperCase();
  const paid = PAID_MEDIUM.test(medium) || PAID_TYPES.has(type) || PLACEMENT.test(medium);
  if (source === "" || source === "direct" || source === "(direct)") return "Direct";
  // A tag that holds a Meta campaign name ("BRAND_A | Sales | ...") instead of a source: a hand-made tag, and the naming is Meta's.
  if (/\|/.test(source) || source.includes("+|+")) return "Meta ads";
  if (/(^|[^a-z])(facebook|fb|instagram|ig|meta)([^a-z]|$)/.test(source)) return paid ? "Meta ads" : "Meta organic";
  if (/google/.test(source)) return paid ? "Google ads" : "Google organic";
  if (/youtube|^yt$/.test(source)) return paid ? "YouTube ads" : "YouTube";
  if (/whatsapp|^wa$/.test(source)) return "WhatsApp";
  if (medium === "email" || type === "NEWSLETTER" || /klaviyo|mailchimp|^email$/.test(source)) return "Email";
  return title(source);
}
