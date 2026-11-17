import { describe, expect, it } from "vitest";
import { CONNECTION_SOURCES, DEFAULT_INTERVAL_MINUTES, INTERVAL_CHOICES, SPECS, cleanAccount, cleanKeys, intervalLabel, isConnectionSource } from "./catalog";
import { CONNECTORS } from "./connectors";

describe("connection catalog", () => {
  it("describes every platform, and says it reads exactly the ones that have a connector", () => {
    for (const source of CONNECTION_SOURCES) {
      const spec = SPECS[source];
      expect(spec.source).toBe(source);
      expect(spec.steps.length).toBeGreaterThan(0);
      expect(spec.keys.length).toBeGreaterThan(0);
      expect(spec.syncs).toBe(CONNECTORS[source] !== undefined);
      expect(INTERVAL_CHOICES).toContain(DEFAULT_INTERVAL_MINUTES[source]);
    }
  });

  it("knows its platforms", () => {
    expect(isConnectionSource("shopify")).toBe(true);
    expect(isConnectionSource("tiktok")).toBe(false);
    expect(isConnectionSource(undefined)).toBe(false);
  });

  it("words the intervals", () => {
    expect(intervalLabel(15)).toBe("every 15 minutes");
    expect(intervalLabel(60)).toBe("every hour");
    expect(intervalLabel(180)).toBe("every 3 hours");
    expect(intervalLabel(1440)).toBe("once a day");
  });
});

describe("cleanAccount", () => {
  it("accepts a Shopify address however it is typed", () => {
    for (const typed of ["crayolaindia.myshopify.com", " https://CrayolaIndia.myshopify.com/admin ", "crayolaindia"]) {
      expect(cleanAccount("shopify", typed)).toEqual({ ok: true, value: "crayolaindia.myshopify.com" });
    }
  });

  it("refuses an address the key could be sent to other than Shopify's", () => {
    for (const typed of ["example.com", "crayolaindia.myshopify.com.evil.io", "evil.io/crayolaindia.myshopify.com", "http://127.0.0.1:9999", "localhost:3000", ""]) {
      expect(cleanAccount("shopify", typed).ok, typed).toBe(false);
    }
  });

  it("allows this computer as a Shopify address only for tests", () => {
    expect(cleanAccount("shopify", "http://127.0.0.1:4010", { allowLocal: true })).toEqual({ ok: true, value: "127.0.0.1:4010" });
    expect(cleanAccount("shopify", "localhost:4010", { allowLocal: false }).ok).toBe(false);
  });

  it("takes a Meta ad account as digits, with or without act_", () => {
    expect(cleanAccount("meta_ads", "act_1234567890")).toEqual({ ok: true, value: "1234567890" });
    expect(cleanAccount("meta_ads", "123 456 7890")).toEqual({ ok: true, value: "1234567890" });
    expect(cleanAccount("meta_ads", "abc").ok).toBe(false);
    expect(cleanAccount("meta_ads", "1234").ok).toBe(false);
  });

  it("takes a Google Ads customer ID of ten digits", () => {
    expect(cleanAccount("google_ads", "123-456-7890")).toEqual({ ok: true, value: "1234567890" });
    expect(cleanAccount("google_ads", "12345").ok).toBe(false);
  });

  it("takes any other account as one word", () => {
    expect(cleanAccount("payu", "gtKFFx")).toEqual({ ok: true, value: "gtKFFx" });
    expect(cleanAccount("prozo", "two words").ok).toBe(false);
  });
});

describe("cleanKeys", () => {
  it("requires and trims what a platform needs", () => {
    expect(cleanKeys("shopify", { accessToken: "  shpat_abc  " })).toEqual({ ok: true, value: { accessToken: "shpat_abc" } });
    expect(cleanKeys("shopify", {}).ok).toBe(false);
    expect(cleanKeys("shopify", { accessToken: 42 }).ok).toBe(false);
  });

  it("takes a Shopify Client ID with its Client secret, or a token, and says what is wrong otherwise", () => {
    expect(cleanKeys("shopify", { clientId: " abc ", clientSecret: "shpss_0123456789abcdef" })).toEqual({ ok: true, value: { clientId: "abc", clientSecret: "shpss_0123456789abcdef" } });
    expect(cleanKeys("shopify", { clientId: "", clientSecret: "", accessToken: "shpat_0123456789abcdef" })).toEqual({ ok: true, value: { accessToken: "shpat_0123456789abcdef" } });
    for (const keys of [{}, { clientId: "abc" }, { clientSecret: "shpss_0123456789abcdef" }]) {
      expect(cleanKeys("shopify", keys), JSON.stringify(Object.keys(keys))).toMatchObject({ ok: false, error: expect.stringMatching(/Client ID and the Client secret/) });
    }
  });

  it("catches a Shopify value in the wrong box", () => {
    expect(cleanKeys("shopify", { accessToken: "shpss_0123456789abcdef" })).toMatchObject({ ok: false, error: expect.stringMatching(/Client secret, not an access token/) });
    expect(cleanKeys("shopify", { clientId: "abc", clientSecret: "shpat_0123456789abcdef" })).toMatchObject({ ok: false, error: expect.stringMatching(/is an access token/) });
    expect(cleanKeys("shopify", { clientId: "abc", clientSecret: "x", accessToken: "shpat_0123456789abcdef" })).toMatchObject({ ok: false, error: expect.stringMatching(/not both/) });
  });

  it("lets optional fields stay empty and drops fields it doesn't know", () => {
    const keys = cleanKeys("google_ads", { developerToken: "a", clientId: "b", clientSecret: "c", refreshToken: "d", loginCustomerId: "", extra: "ignored" });
    expect(keys).toEqual({ ok: true, value: { developerToken: "a", clientId: "b", clientSecret: "c", refreshToken: "d" } });
  });

  it("refuses an absurdly long key", () => {
    expect(cleanKeys("shopify", { accessToken: "x".repeat(5000) }).ok).toBe(false);
  });
});

describe("GoKwik", () => {
  it("can be connected for a brand, with its keys saved but not read yet", () => {
    expect(SPECS.gokwik.syncs).toBe(false);
    expect(cleanAccount("gokwik", "merchant_123").ok).toBe(true);
    expect(cleanKeys("gokwik", { appId: "abc" }).ok).toBe(false);
    expect(cleanKeys("gokwik", { appId: "abc", appSecret: "xyz" }).ok).toBe(true);
  });
});
