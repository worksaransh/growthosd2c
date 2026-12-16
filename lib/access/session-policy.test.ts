import { beforeAll, describe, expect, it } from "vitest";
import { SESSION_ABSOLUTE_MS, checkResync, makeResync, sessionExpired } from "./session-policy";

beforeAll(() => {
  process.env.AUTH_SECRET = "a-test-auth-secret-that-is-long-enough";
});

const DAY = 24 * 60 * 60 * 1000;

describe("sessionExpired", () => {
  const now = Date.parse("2026-11-14T10:00:00Z");

  it("ends a sign-in 30 days after it began, however active it was", () => {
    expect(sessionExpired(now - 29 * DAY, now)).toBe(false);
    expect(sessionExpired(now - SESSION_ABSOLUTE_MS, now)).toBe(false);
    expect(sessionExpired(now - SESSION_ABSOLUTE_MS - 1, now)).toBe(true);
    expect(sessionExpired(now - 90 * DAY, now)).toBe(true);
  });

  it("counts a session with no start time as just begun", () => {
    expect(sessionExpired(undefined, now)).toBe(false);
  });
});

describe("the proof that lets the session which changed its own security settings keep going", () => {
  const now = 1_800_000_000_000;

  it("is accepted for the same person and the version the database holds, within two minutes", () => {
    const proof = makeResync("user-1", 4, now);
    expect(checkResync(proof, "user-1", 4, now)).toBe(true);
    expect(checkResync(proof, "user-1", 4, now + 119_000)).toBe(true);
  });

  it("is refused for another person, another version, or after two minutes", () => {
    const proof = makeResync("user-1", 4, now);
    expect(checkResync(proof, "user-2", 4, now)).toBe(false);
    expect(checkResync(proof, "user-1", 5, now)).toBe(false); // the version moved on again: this proof is stale
    expect(checkResync(proof, "user-1", 4, now + 121_000)).toBe(false);
    expect(checkResync(proof, "user-1", 4, now - 60_000)).toBe(false); // from the future
  });

  it("is refused when it was changed or made up", () => {
    const proof = makeResync("user-1", 4, now);
    expect(checkResync({ ...proof, sv: 5 }, "user-1", 5, now)).toBe(false);
    expect(checkResync({ ...proof, proof: proof.proof.replace(/.$/, "0") === proof.proof ? "x".repeat(64) : proof.proof.replace(/.$/, "0") }, "user-1", 4, now)).toBe(false);
    expect(checkResync({ sv: 4, at: now, proof: "0".repeat(64) }, "user-1", 4, now)).toBe(false);
    for (const junk of [null, undefined, "proof", 4, {}, { sv: "4", at: now, proof: "x" }]) expect(checkResync(junk, "user-1", 4, now)).toBe(false);
  });

  it("can't be made with a different secret", () => {
    const proof = makeResync("user-1", 4, now);
    process.env.AUTH_SECRET = "another-secret-entirely-different-one";
    try {
      expect(checkResync(proof, "user-1", 4, now)).toBe(false);
    } finally {
      process.env.AUTH_SECRET = "a-test-auth-secret-that-is-long-enough";
    }
  });
});
