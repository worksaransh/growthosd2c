import { describe, expect, it } from "vitest";
import { base32Decode, base32Encode, formatSecret, generateSecret, otpauthUri, stepAt, totpCode, verifyTotp } from "./totp";

// RFC 6238, appendix B: the SHA-1 secret is the ASCII string "12345678901234567890". The RFC's codes are
// 8 digits; the last 6 of each are what a 6-digit authenticator shows.
const RFC_SECRET = base32Encode(Buffer.from("12345678901234567890"));
const RFC_CASES: [number, string][] = [
  [59, "287082"],
  [1111111109, "081804"],
  [1111111111, "050471"],
  [1234567890, "005924"],
  [2000000000, "279037"],
  [20000000000, "353130"],
];

describe("base32", () => {
  it("round-trips bytes and tolerates how people paste a secret", () => {
    const bytes = Buffer.from("hello world, 12345");
    expect(base32Decode(base32Encode(bytes)).equals(bytes)).toBe(true);
    expect(base32Encode(Buffer.from("hello world"))).toBe("NBSWY3DPEB3W64TMMQ");
    expect(base32Decode("nbsw y3dp-eb3w 64tm mq======").toString()).toBe("hello world");
  });

  it("refuses characters that aren't base32", () => {
    expect(() => base32Decode("ABC1")).toThrow();
  });
});

describe("totpCode", () => {
  it.each(RFC_CASES)("matches the RFC 6238 vector at t=%i", (seconds, code) => {
    expect(totpCode(RFC_SECRET, stepAt(new Date(seconds * 1000)))).toBe(code);
  });
});

describe("verifyTotp", () => {
  const now = new Date(1111111111 * 1000);
  const step = stepAt(now);

  it("accepts the current code, with or without the space apps put in the middle", () => {
    expect(verifyTotp(RFC_SECRET, "050471", now, null)).toEqual({ ok: true, step });
    expect(verifyTotp(RFC_SECRET, "050 471", now, null)).toEqual({ ok: true, step });
  });

  it("allows a step either side for clock drift, and no more", () => {
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 1), now, null)).toEqual({ ok: true, step: step - 1 });
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step + 1), now, null)).toEqual({ ok: true, step: step + 1 });
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 2), now, null)).toEqual({ ok: false });
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step + 2), now, null)).toEqual({ ok: false });
  });

  it("refuses a code for a step that was already used, or an earlier one", () => {
    expect(verifyTotp(RFC_SECRET, "050471", now, step)).toEqual({ ok: false });
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 1), now, step)).toEqual({ ok: false });
    expect(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step + 1), now, step)).toEqual({ ok: true, step: step + 1 });
  });

  it("refuses anything that isn't six digits", () => {
    for (const typed of ["", "12345", "1234567", "abcdef", "05047a"]) {
      expect(verifyTotp(RFC_SECRET, typed, now, null)).toEqual({ ok: false });
    }
  });

  it("ignores stray spaces around a pasted code", () => {
    expect(verifyTotp(RFC_SECRET, " 050471 ", now, null)).toEqual({ ok: true, step });
  });

  it("refuses a wrong code", () => {
    expect(verifyTotp(RFC_SECRET, "000000", now, null)).toEqual({ ok: false });
  });
});

describe("secrets and the QR address", () => {
  it("makes a 160-bit secret that is different every time", () => {
    const first = generateSecret();
    expect(first).toMatch(/^[A-Z2-7]{32}$/);
    expect(generateSecret()).not.toBe(first);
  });

  it("groups a secret in fours for reading", () => {
    expect(formatSecret("ABCDEFGHIJKLMNOP")).toBe("ABCD EFGH IJKL MNOP");
  });

  it("builds an otpauth address that carries the issuer and account", () => {
    const uri = otpauthUri({ issuer: "D2C Growth", account: "a+b@company.in", secret: "ABCDEFGH" });
    expect(uri.startsWith("otpauth://totp/D2C%20Growth:a%2Bb%40company.in?")).toBe(true);
    const params = new URL(uri).searchParams;
    expect(params.get("secret")).toBe("ABCDEFGH");
    expect(params.get("issuer")).toBe("D2C Growth");
    expect(params.get("digits")).toBe("6");
    expect(params.get("period")).toBe("30");
    expect(params.get("algorithm")).toBe("SHA1");
  });
});
