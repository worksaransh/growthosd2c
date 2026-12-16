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
  it("treats Meta's catalog ads, creator partnership ads and ad-id mediums as paid", () => {
    expect(channelOf(v("facebook", { utmMedium: "product_sync" }))).toBe("Meta ads");
    expect(channelOf(v("instagram", { utmMedium: "partnership_ad" }))).toBe("Meta ads");
    expect(channelOf(v("facebook", { utmMedium: "6986418665698" }))).toBe("Meta ads");
    expect(channelOf(v("ig", { utmMedium: "paid_social" }))).toBe("Meta ads");
  });
  it("reads a Meta campaign name written into the source as Meta ads, and keeps messaging and AI referrals under their own names", () => {
    expect(channelOf(v("brand-a | sales | vector calligraphy chrome trim | india"))).toBe("Meta ads");
    expect(channelOf(v("brand-a+|+sales+|+vector"))).toBe("Meta ads");
    expect(channelOf(v("kwikengage", { utmMedium: "automation" }))).toBe("Kwikengage");
    expect(channelOf(v("chatgpt.com"))).toBe("Chatgpt.com");
  });
  it("reads a Meta placement name in the medium as an ad", () => {
    expect(channelOf(v("facebook", { utmMedium: "Instagram_Feed" }))).toBe("Meta ads");
    expect(channelOf(v("facebook", { utmMedium: "Facebook_Mobile_Reels" }))).toBe("Meta ads");
  });
  it("lets the campaign link's own utm_source win over Shopify's name for it", () => {
    expect(channelOf(v("direct", { utmSource: "google", utmMedium: "cpc" }))).toBe("Google ads");
  });
});
