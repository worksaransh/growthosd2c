// A one-way fingerprint of a buyer's phone or email. The same person gives the same fingerprint wherever they appear (a GoKwik cart, a Shopify order), so they can be matched,
// while the number or address itself is never written down for carts. Keyed with the app's secret: without it the fingerprints cannot be turned back or guessed from a phone list.
import { createHmac } from "node:crypto";

/** The last ten digits of a phone, whatever way it was typed (+91, 0, spaces, dashes). Fewer than ten digits is not a usable number. */
export function normalizePhone(v: string | null | undefined): string | null {
  const digits = (v ?? "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : null;
}

export function normalizeEmail(v: string | null | undefined): string | null {
  const e = (v ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}

function secret(): string {
  const s = process.env.BUYER_KEY_SECRET || process.env.AUTH_SECRET;
  if (!s) throw new Error("Set AUTH_SECRET (or BUYER_KEY_SECRET) so buyers can be matched without keeping their details.");
  return s;
}

const mac = (kind: "p" | "e", v: string) => createHmac("sha256", secret()).update(`${kind}:${v}`).digest("hex").slice(0, 32);

export const phoneKey = (v: string | null | undefined): string | null => {
  const n = normalizePhone(v);
  return n ? mac("p", n) : null;
};
export const emailKey = (v: string | null | undefined): string | null => {
  const e = normalizeEmail(v);
  return e ? mac("e", e) : null;
};
