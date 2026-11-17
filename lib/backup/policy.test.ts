import { describe, expect, it } from "vitest";
import { DEFAULT_POLICY, backupDue, backupName, compareCounts, parseBackupName, policyFromEnv, selectToKeep, type BackupFile } from "./policy";

const at = (iso: string) => new Date(iso);
const file = (stamp: string): BackupFile => {
  const [date, time] = stamp.split(" ");
  const createdAt = new Date(`${date}T${time}:00`);
  return { name: backupName(createdAt), createdAt };
};

describe("backup names", () => {
  it("round-trips a moment, in the computer's own time", () => {
    const date = new Date(2026, 10, 14, 9, 5);
    expect(backupName(date)).toBe("auto-2026-11-14-0905.dump");
    expect(parseBackupName("auto-2026-11-14-0905.dump")?.getTime()).toBe(date.getTime());
  });

  it("knows only the files it made", () => {
    for (const name of ["d2c_growth-before-updates-2026-11-14-1341.sql", "auto-2026-11-14-0905.dump.json", "auto-2026-13-40-0905.dump", "notes.txt", "auto-2026-02-31-0905.dump"]) {
      expect(parseBackupName(name), name).toBeNull();
    }
  });
});

describe("policyFromEnv", () => {
  it("has sensible defaults", () => {
    expect(policyFromEnv({})).toEqual(DEFAULT_POLICY);
    expect(DEFAULT_POLICY).toEqual({ everyHours: 24, keepDaily: 7, keepWeekly: 4, keepMonthly: 6 });
  });

  it("reads the settings, and ignores anything that isn't a sensible whole number", () => {
    expect(policyFromEnv({ D2C_BACKUP_EVERY_HOURS: "6", D2C_BACKUP_KEEP_DAILY: "14", D2C_BACKUP_KEEP_WEEKLY: "0", D2C_BACKUP_KEEP_MONTHLY: "12" })).toEqual({ everyHours: 6, keepDaily: 14, keepWeekly: 0, keepMonthly: 12 });
    expect(policyFromEnv({ D2C_BACKUP_EVERY_HOURS: "0", D2C_BACKUP_KEEP_DAILY: "-3", D2C_BACKUP_KEEP_WEEKLY: "two", D2C_BACKUP_KEEP_MONTHLY: "1.5" })).toEqual(DEFAULT_POLICY);
    expect(policyFromEnv({ D2C_BACKUP_KEEP_DAILY: "0" }).keepDaily).toBe(DEFAULT_POLICY.keepDaily); // at least one daily copy
  });
});

describe("backupDue", () => {
  it("is due when there is no backup, or the last verified one is old enough", () => {
    const now = at("2026-11-14T12:00:00Z");
    expect(backupDue(null, now, 24)).toBe(true);
    expect(backupDue(at("2026-11-13T12:00:01Z"), now, 24)).toBe(false);
    expect(backupDue(at("2026-11-13T12:00:00Z"), now, 24)).toBe(true);
    expect(backupDue(at("2026-11-14T08:00:00Z"), now, 6)).toBe(false);
  });
});

describe("selectToKeep", () => {
  const policy = { everyHours: 24, keepDaily: 3, keepWeekly: 2, keepMonthly: 2 };
  const names = (files: BackupFile[], keep: Set<string>) => files.filter((f) => keep.has(f.name)).map((f) => f.name.slice(5, 15) + " " + f.name.slice(16, 20));

  it("keeps the newest of each of the last days, weeks and months, and drops the rest", () => {
    const files = [
      file("2026-11-14 02:00"), file("2026-11-14 14:00"), // two on the 14th: only the later is a daily keeper
      file("2026-11-13 02:00"), file("2026-11-12 02:00"), file("2026-11-11 02:00"),
      file("2026-11-04 02:00"), // Wed of the week before last (weeks start Monday): newest of its week
      file("2026-10-20 02:00"), file("2026-10-05 02:00"), file("2026-09-15 02:00"), file("2026-08-01 02:00"),
    ];
    const kept = names(files, selectToKeep(files, policy));
    expect(kept).toEqual(expect.arrayContaining(["2026-11-14 1400", "2026-11-13 0200", "2026-11-12 0200"])); // the last three days
    expect(kept).not.toContain("2026-11-14 0200"); // an older copy of a day already kept
    expect(kept).not.toContain("2026-11-11 0200"); // a fourth day
    expect(kept).toContain("2026-11-04 0200"); // the second of the last two weeks
    expect(kept).toContain("2026-10-20 0200"); // the newest of October: one of the last two months
    expect(kept).not.toContain("2026-08-01 0200"); // older than the months kept
  });

  it("always keeps the newest copy, however the settings are set", () => {
    const files = [file("2026-11-14 02:00"), file("2026-11-13 02:00")];
    expect([...selectToKeep(files, { everyHours: 24, keepDaily: 1, keepWeekly: 0, keepMonthly: 0 })]).toEqual([files[0].name]);
    expect(selectToKeep([], DEFAULT_POLICY).size).toBe(0);
  });

  it("keeps everything while there are fewer copies than the settings allow", () => {
    const files = [file("2026-11-14 02:00"), file("2026-11-13 02:00"), file("2026-11-12 02:00")];
    expect(selectToKeep(files, DEFAULT_POLICY).size).toBe(3);
  });
});

describe("compareCounts", () => {
  it("is empty for identical databases", () => {
    expect(compareCounts({ orders: 10, customers: 4 }, { customers: 4, orders: 10 })).toEqual([]);
  });

  it("names every difference: a short table, a missing table and an extra table", () => {
    const problems = compareCounts({ orders: 10, customers: 4, shipments: 0 }, { orders: 9, customers: 4, extra: 1 });
    expect(problems.join("|")).toContain("table orders has 9 rows in the copy but 10 in the database");
    expect(problems.join("|")).toContain("table shipments is missing from the restored copy");
    expect(problems.join("|")).toContain("table extra is in the restored copy but not in the database");
    expect(problems).toHaveLength(3);
  });
});
