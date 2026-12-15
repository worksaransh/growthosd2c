import { describe, expect, it } from "vitest";
import { MAX_BACKOFF_MINUTES, describeWait, isDue, nextAfterFailure, nextAfterSuccess } from "./schedule";

const NOW = new Date("2026-11-14T10:00:00Z");
const minutesLater = (date: Date) => (date.getTime() - NOW.getTime()) / 60_000;

describe("when a connection is read next", () => {
  it("waits one interval after a good read", () => {
    expect(minutesLater(nextAfterSuccess(NOW, 30))).toBe(30);
  });

  it("waits twice as long after each failure in a row, up to six hours", () => {
    expect([1, 2, 3, 4, 5].map((failures) => minutesLater(nextAfterFailure(NOW, 30, failures)))).toEqual([30, 60, 120, 240, 360]);
    expect(minutesLater(nextAfterFailure(NOW, 360, 9))).toBe(MAX_BACKOFF_MINUTES);
    expect(minutesLater(nextAfterFailure(NOW, 60, 0))).toBe(60);
  });

  it("is due when asked for, or when its time has come and it is automatic", () => {
    const base = { autoSync: true, nextRunAt: new Date("2026-11-14T09:59:00Z"), syncRequestedAt: null, runningSince: null };
    expect(isDue(base, NOW)).toBe(true);
    expect(isDue({ ...base, nextRunAt: new Date("2026-11-14T10:01:00Z") }, NOW)).toBe(false);
    expect(isDue({ ...base, autoSync: false }, NOW)).toBe(false);
    expect(isDue({ ...base, autoSync: false, syncRequestedAt: NOW }, NOW)).toBe(true);
    expect(isDue({ ...base, nextRunAt: null }, NOW)).toBe(false);
  });

  it("is never due while it is running", () => {
    expect(isDue({ autoSync: true, nextRunAt: new Date(0), syncRequestedAt: NOW, runningSince: NOW }, NOW)).toBe(false);
  });

  it("words the wait", () => {
    expect(describeWait(null, NOW)).toBe("not scheduled");
    expect(describeWait(new Date("2026-11-14T09:00:00Z"), NOW)).toBe("due now");
    expect(describeWait(new Date("2026-11-14T10:01:00Z"), NOW)).toBe("in 1 minute");
    expect(describeWait(new Date("2026-11-14T10:45:00Z"), NOW)).toBe("in 45 minutes");
    expect(describeWait(new Date("2026-11-14T13:00:00Z"), NOW)).toBe("in 3 hours");
  });
});

describe("platforms with a daily allowance", () => {
  it("are not tried again before tomorrow after a failure", () => {
    const now = new Date("2026-12-15T05:00:00Z");
    expect(nextAfterFailure(now, 1440, 3, "clarity").toISOString()).toBe("2026-12-16T05:00:00.000Z");
    expect(nextAfterFailure(now, 60, 1, "shopify").toISOString()).toBe("2026-12-15T06:00:00.000Z");
  });
});
