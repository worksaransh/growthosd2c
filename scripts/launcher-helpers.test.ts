import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appPort, appUrl, browserCandidates, findBrowser, healthUrl, needsBuild, newestModified, pendingMigrations, postgresBinDir, stamp } from "./launcher-helpers.mjs";

describe("appPort", () => {
  it("is 3000 unless told otherwise, so the installed app always finds the same address", () => {
    expect(appPort({})).toBe(3000);
    expect(appPort({ D2C_PORT: "" })).toBe(3000);
    expect(appPort({ D2C_PORT: "  " })).toBe(3000);
    expect(appPort({ D2C_PORT: "3100" })).toBe(3100);
  });

  it("refuses a port that isn't a usable number rather than starting somewhere unexpected", () => {
    for (const bad of ["abc", "80", "99999", "30.5", "-3000", "3000x"]) expect(() => appPort({ D2C_PORT: bad })).toThrow(/D2C_PORT/);
  });

  it("opens the app by name and asks about its health on this computer only", () => {
    expect(appUrl(3000)).toBe("http://localhost:3000");
    expect(healthUrl(3100)).toBe("http://127.0.0.1:3100/api/health");
  });
});

describe("needsBuild", () => {
  it("builds when there is no build, or when the code changed after it", () => {
    expect(needsBuild(null, 0)).toBe(true);
    expect(needsBuild(1000, 1001)).toBe(true);
  });

  it("leaves an up-to-date build alone", () => {
    expect(needsBuild(1000, 1000)).toBe(false);
    expect(needsBuild(1000, 10)).toBe(false);
  });
});

describe("pendingMigrations", () => {
  it("lists what the code has and the database lacks, oldest first", () => {
    expect(pendingMigrations(["a", "b"], ["c", "a", "b", "d"])).toEqual(["c", "d"]);
    expect(pendingMigrations([], ["b", "a"])).toEqual(["a", "b"]);
    expect(pendingMigrations(["a"], ["a"])).toEqual([]);
    // A database ahead of the code (an older copy of the app) has nothing pending: the launcher never undoes anything.
    expect(pendingMigrations(["a", "z"], ["a"])).toEqual([]);
  });
});

describe("browsers", () => {
  const env = { ProgramFiles: "C:\\Program Files", "ProgramFiles(x86)": "C:\\Program Files (x86)", LOCALAPPDATA: "C:\\Users\\me\\AppData\\Local" };

  it("prefers Chrome, then Edge, wherever each is installed", () => {
    const list = browserCandidates(env);
    expect(list).toHaveLength(6);
    expect(list.slice(0, 3).every((path) => path.endsWith("chrome.exe"))).toBe(true);
    expect(list.slice(3).every((path) => path.endsWith("msedge.exe"))).toBe(true);
  });

  it("picks the first one that exists, or says there is none", () => {
    const edge = browserCandidates(env)[4];
    expect(findBrowser(env, (path: string) => path === edge)).toBe(edge);
    expect(findBrowser(env, () => false)).toBeNull();
    expect(findBrowser({}, () => true)).toBeNull();
  });
});

describe("postgresBinDir", () => {
  it("uses PG_BIN when set, else the newest installed version, else the PATH", () => {
    expect(postgresBinDir({ PG_BIN: "D:\\pg\\bin" }, () => false)).toBe("D:\\pg\\bin");
    expect(postgresBinDir({}, (dir: string) => dir.includes("\\17\\") || dir.includes("\\16\\"))).toBe("C:\\Program Files\\PostgreSQL\\17\\bin");
    expect(postgresBinDir({}, () => false)).toBe("");
  });
});

describe("stamp", () => {
  it("is sortable and has nothing a file name can't hold", () => {
    expect(stamp(new Date(2026, 10, 3, 9, 5))).toBe("2026-11-03-0905");
  });
});

describe("newestModified", () => {
  let dir = "";
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "d2c-launcher-"));
    mkdirSync(join(dir, "app", "deep"), { recursive: true });
    mkdirSync(join(dir, "node_modules", "pkg"), { recursive: true });
    writeFileSync(join(dir, "app", "page.tsx"), "x");
    writeFileSync(join(dir, "app", "deep", "thing.ts"), "x");
    writeFileSync(join(dir, "app", "thing.test.ts"), "x");
    writeFileSync(join(dir, "node_modules", "pkg", "index.js"), "x");
    writeFileSync(join(dir, "package.json"), "x");
    const at = (path: string, seconds: number) => utimesSync(join(dir, path), seconds, seconds);
    at("app/page.tsx", 100);
    at("app/deep/thing.ts", 300);
    at("app/thing.test.ts", 900);
    at("node_modules/pkg/index.js", 800);
    at("package.json", 200);
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("finds the newest file, however deep, and ignores folders and files that don't go into a build", () => {
    const ignore = (name: string) => name.endsWith(".test.ts");
    expect(newestModified([join(dir, "app"), join(dir, "package.json")], { ignore })).toBe(300_000);
    expect(newestModified([join(dir, "package.json")], { ignore })).toBe(200_000);
  });

  it("never looks inside node_modules, and counts a test file only if asked to", () => {
    expect(newestModified([dir])).toBe(900_000);
    expect(newestModified([dir], { ignore: (name: string) => name.endsWith(".test.ts") })).toBe(300_000);
  });

  it("copes with a listed path that doesn't exist", () => {
    expect(newestModified([join(dir, "nope"), join(dir, "package.json")])).toBe(200_000);
    expect(newestModified([join(dir, "nope")])).toBe(0);
  });
});
