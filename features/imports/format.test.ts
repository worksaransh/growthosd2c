import { describe, expect, it } from "vitest";
import { formatBytes, formatDay, formatRange, formatWhen } from "./format";

describe("formatBytes", () => {
  it("picks a unit that reads naturally", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(200 * 1024)).toBe("200 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
    expect(formatBytes(200 * 1024 * 1024)).toBe("200 MB");
    expect(formatBytes(3 * 1024 * 1024 * 1024)).toBe("3.0 GB");
  });
});

describe("dates", () => {
  it("writes a day without depending on the machine's locale", () => {
    expect(formatDay("2026-09-01")).toBe("1 Sep 2026");
    expect(formatDay("2026-12-31")).toBe("31 Dec 2026");
  });

  it("shows a range, a single day, or a dash", () => {
    expect(formatRange({ from: "2026-09-01", to: "2026-09-30" })).toBe("1 Sep 2026 to 30 Sep 2026");
    expect(formatRange({ from: "2026-09-05", to: "2026-09-05" })).toBe("5 Sep 2026");
    expect(formatRange(null)).toBe("—");
  });

  it("shows an instant in the business time zone, which can be a different day from UTC", () => {
    expect(formatWhen("2026-09-01T20:00:00Z", "UTC")).toBe("1 Sep 2026, 20:00");
    expect(formatWhen("2026-09-01T20:00:00Z", "Asia/Kolkata")).toBe("2 Sep 2026, 01:30");
    expect(formatWhen("2026-09-01T18:30:00Z", "Asia/Kolkata")).toBe("2 Sep 2026, 00:00");
  });
});
