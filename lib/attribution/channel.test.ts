import { describe, expect, it } from "vitest";
import { channelOf } from "./channel";

const v = (source: string | null, over: Partial<Parameters<typeof channelOf>[0]> = {}) => ({ source, sourceType: null, utmSource: null, utmMedium: null, ...over });

describe("channelOf", () => {
  it("calls a visit with no source direct", () => {
    expect(channelOf(v(null))).toBe("Direct");
    expect(channelOf(v("direct"))).toBe("Direct");
  });
  it("tells Meta paid from Meta organic by the campaign medium or the kind of marketing", () => {
    expect(channelOf(v("facebook", { utmSource: "fb", utmMedium: "paid_social" }))).toBe("Meta ads");
    expect(channelOf(v("instagram", { sourceType: "AD" }))).toBe("Meta ads");
    expect(channelOf(v("instagram"))).toBe("Meta organic");
  });
  it("tells Google ads from Google organic", () => {
    expect(channelOf(v("google", { utmMedium: "cpc" }))).toBe("Google ads");
    expect(channelOf(v("google", { sourceType: "SEARCH" }))).toBe("Google organic");
  });
  it("does not take a word that merely contains fb or ig for Meta", () => {
    expect(channelOf(v("bigcartel"))).toBe("Bigcartel");
  });
  it("recognises email and WhatsApp, and keeps any other source under its own name", () => {
    expect(channelOf(v("klaviyo"))).toBe("Email");
    expect(channelOf(v("x", { utmMedium: "email" }))).toBe("Email");
    expect(channelOf(v("whatsapp"))).toBe("WhatsApp");
    expect(channelOf(v("perfmax_partner"))).toBe("Perfmax_partner");
  });
  it("lets the campaign link's own utm_source win over Shopify's name for it", () => {
    expect(channelOf(v("direct", { utmSource: "google", utmMedium: "cpc" }))).toBe("Google ads");
  });
});
