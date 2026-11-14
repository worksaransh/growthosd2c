import { describe, expect, it } from "vitest";
import { open, seal } from "./secret-box";

const KEY = "a-test-auth-secret-that-is-long-enough";

describe("secret box", () => {
  it("round-trips a secret", () => {
    expect(open(seal("JBSWY3DPEHPK3PXP", KEY), KEY)).toBe("JBSWY3DPEHPK3PXP");
  });

  it("never seals the same text the same way twice", () => {
    expect(seal("JBSWY3DPEHPK3PXP", KEY)).not.toBe(seal("JBSWY3DPEHPK3PXP", KEY));
  });

  it("doesn't contain the secret in the stored form", () => {
    expect(seal("JBSWY3DPEHPK3PXP", KEY)).not.toContain("JBSWY3DPEHPK3PXP");
  });

  it("refuses a different key", () => {
    expect(() => open(seal("JBSWY3DPEHPK3PXP", KEY), "another-secret-entirely-different-one")).toThrow();
  });

  it("refuses a value that was altered", () => {
    const [version, iv, body, tag] = seal("JBSWY3DPEHPK3PXP", KEY).split(".");
    const flipped = Buffer.from(body, "base64url");
    flipped[0] ^= 1;
    expect(() => open([version, iv, flipped.toString("base64url"), tag].join("."), KEY)).toThrow();
  });

  it("refuses something that was never sealed", () => {
    expect(() => open("plain text", KEY)).toThrow();
    expect(() => open("v2.a.b.c", KEY)).toThrow();
  });
});

describe("secret box purposes", () => {
  it("keeps what was sealed for one purpose from being opened as another", () => {
    const sealed = seal("some-secret-value", KEY, "connection-keys-v1");
    expect(open(sealed, KEY, "connection-keys-v1")).toBe("some-secret-value");
    expect(() => open(sealed, KEY)).toThrow();
    expect(() => open(sealed, KEY, "something-else")).toThrow();
  });
});
