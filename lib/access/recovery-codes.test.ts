import { describe, expect, it } from "vitest";
import {
  RECOVERY_CODE_COUNT,
  generateRecoveryCode,
  generateRecoveryCodes,
  hashRecoveryCode,
  looksLikeRecoveryCode,
  normalizeRecoveryCode,
} from "./recovery-codes";

describe("recovery codes", () => {
  it("come as four groups of four, from letters and digits that can't be misread", () => {
    expect(generateRecoveryCode()).toMatch(/^[A-HJ-NP-Z2-9]{4}(-[A-HJ-NP-Z2-9]{4}){3}$/);
  });

  it("are made ten at a time, all different", () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(RECOVERY_CODE_COUNT);
    expect(new Set(codes).size).toBe(RECOVERY_CODE_COUNT);
  });

  it("are read the way they were written, however they're typed back", () => {
    expect(normalizeRecoveryCode("abcd efgh-jkmn pqrs")).toBe("ABCDEFGHJKMNPQRS");
    expect(hashRecoveryCode("abcd-efgh-jkmn-pqrs")).toBe(hashRecoveryCode("ABCD EFGH JKMN PQRS"));
    expect(hashRecoveryCode("ABCD-EFGH-JKMN-PQRS")).not.toBe(hashRecoveryCode("ABCD-EFGH-JKMN-PQRT"));
  });

  it("are told apart from the six digits an authenticator app shows", () => {
    expect(looksLikeRecoveryCode("ABCD-EFGH-JKMN-PQRS")).toBe(true);
    expect(looksLikeRecoveryCode("abcdefghjkmnpqrs")).toBe(true);
    expect(looksLikeRecoveryCode("123456")).toBe(false);
    expect(looksLikeRecoveryCode("050 471")).toBe(false);
    expect(looksLikeRecoveryCode("ABCD-EFGH-JKMN")).toBe(false);
  });

  it("store only a hash, never the code", () => {
    const code = generateRecoveryCode();
    expect(hashRecoveryCode(code)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashRecoveryCode(code)).not.toContain(normalizeRecoveryCode(code));
  });
});
