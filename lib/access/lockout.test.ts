import { describe, expect, it } from "vitest";
import { LOCK_MINUTES, MAX_FAILED_SIGN_INS, afterFailure, lockState, pauseEnd } from "./lockout";

const now = new Date("2026-11-05T10:00:00Z");
const inMinutes = (minutes: number) => new Date(now.getTime() + minutes * 60_000);

describe("afterFailure", () => {
  it("counts failures without locking until the limit is reached", () => {
    expect(afterFailure(0, now)).toEqual({ failedSignIns: 1, lockedUntil: null });
    expect(afterFailure(MAX_FAILED_SIGN_INS - 2, now)).toEqual({ failedSignIns: MAX_FAILED_SIGN_INS - 1, lockedUntil: null });
  });

  it("locks the account for 15 minutes on the fifth failure", () => {
    expect(afterFailure(MAX_FAILED_SIGN_INS - 1, now)).toEqual({ failedSignIns: MAX_FAILED_SIGN_INS, lockedUntil: inMinutes(LOCK_MINUTES) });
  });

  it("locks again on the very next failure after a lock ran out, so only one guess is allowed per pause", () => {
    expect(afterFailure(MAX_FAILED_SIGN_INS, now).lockedUntil).toEqual(inMinutes(LOCK_MINUTES));
    expect(afterFailure(MAX_FAILED_SIGN_INS + 7, now).lockedUntil).toEqual(inMinutes(LOCK_MINUTES));
  });
});

describe("lockState", () => {
  it("is open when there is no lock, or it has run out", () => {
    expect(lockState(null, now)).toEqual({ locked: false });
    expect(lockState(inMinutes(-1), now)).toEqual({ locked: false });
    expect(lockState(now, now)).toEqual({ locked: false });
  });

  it("says how many minutes are left, rounded up", () => {
    expect(lockState(inMinutes(15), now)).toEqual({ locked: true, minutes: 15 });
    expect(lockState(new Date(now.getTime() + 61_000), now)).toEqual({ locked: true, minutes: 2 });
    expect(lockState(new Date(now.getTime() + 1_000), now)).toEqual({ locked: true, minutes: 1 });
  });
});

describe("pauseEnd", () => {
  it("is the pause length after the moment it starts, and agrees with afterFailure", () => {
    expect(pauseEnd(now)).toEqual(inMinutes(LOCK_MINUTES));
    expect(afterFailure(MAX_FAILED_SIGN_INS - 1, now).lockedUntil).toEqual(pauseEnd(now));
  });
});
