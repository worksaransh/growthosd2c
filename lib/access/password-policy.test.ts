import { describe, expect, it } from "vitest";
import { MAX_PASSWORD_BYTES, MIN_PASSWORD_LENGTH, validateNewPassword } from "./password-policy";

describe("validateNewPassword", () => {
  it("accepts a reasonable password", () => {
    expect(validateNewPassword("correct-horse-battery")).toBeNull();
    expect(validateNewPassword("Kq7mWx2PvNd4")).toBeNull();
  });

  it("wants a minimum length", () => {
    expect(validateNewPassword("a".repeat(MIN_PASSWORD_LENGTH - 1))).toBe(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
    expect(validateNewPassword("abcdefghij")).toBeNull();
  });

  it("counts bytes, not characters, for the upper limit", () => {
    expect(validateNewPassword("abcdefghijkl".repeat(6))).toBeNull(); // 72 bytes
    expect(validateNewPassword("abcdefghijkl".repeat(6) + "m")).toMatch(/at most 72 bytes/); // 73
    // 40 two-byte characters is only 40 characters but 80 bytes.
    expect(validateNewPassword("é".repeat(40))).toMatch(/at most 72 bytes/);
    expect(MAX_PASSWORD_BYTES).toBe(72);
  });

  it("refuses the email address as a password, in any case", () => {
    expect(validateNewPassword("Priya@Company.com", { email: "priya@company.com" })).toMatch(/email address/);
  });

  it("refuses staying on the current password", () => {
    expect(validateNewPassword("sameas-before-1", { current: "sameas-before-1" })).toMatch(/haven't used/);
  });

  it("refuses passwords with almost no variety", () => {
    expect(validateNewPassword("aaaaaaaaaaaa")).toMatch(/more variety/);
    expect(validateNewPassword("abababababab")).toMatch(/more variety/);
  });
});
