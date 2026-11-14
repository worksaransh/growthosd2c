import { beforeAll, describe, expect, it } from "vitest";
import { open, seal } from "@/lib/access/secret-box";
import { hintOf, openKeys, scrub, sealKeys } from "./vault";

beforeAll(() => {
  process.env.AUTH_SECRET = "a-test-auth-secret-that-is-long-enough";
});

describe("the key vault", () => {
  it("round-trips keys and keeps them out of the stored text", () => {
    const sealed = sealKeys({ accessToken: "shpat_0123456789abcdef" });
    expect(sealed).not.toContain("shpat");
    expect(openKeys(sealed)).toEqual({ accessToken: "shpat_0123456789abcdef" });
  });

  it("can't be opened as something else, or the other way round", () => {
    const sealed = sealKeys({ accessToken: "shpat_0123456789abcdef" });
    expect(() => open(sealed)).toThrow();
    expect(() => openKeys(seal(JSON.stringify({ accessToken: "x" })))).toThrow();
  });

  it("shows only the last four characters of a long key, and nothing of a short one", () => {
    expect(hintOf("shopify", { accessToken: "shpat_0123456789abcdef" })).toBe("…cdef");
    expect(hintOf("shopify", { accessToken: "short" })).toBeNull();
    expect(hintOf("shopify", { clientId: "client-id-abc", clientSecret: "shpss_0123456789wxyz" })).toBe("…wxyz");
    expect(hintOf("google_ads", { developerToken: "abcdefghijklmnop", clientSecret: "zzzzzzzzzzzzzzzz" })).toBe("…mnop");
  });

  it("takes every key out of a message", () => {
    const keys = { accessToken: "shpat_0123456789abcdef", other: "tiny" };
    expect(scrub("Bad token shpat_0123456789abcdef, sorry", keys)).toBe("Bad token [key], sorry");
    expect(scrub("x".repeat(900), keys)).toHaveLength(500);
    // A very short value is left alone: removing "tiny" from every message would garble the rest.
    expect(scrub("a tiny problem", keys)).toBe("a tiny problem");
  });
});
