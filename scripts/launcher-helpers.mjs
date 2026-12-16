// The small, decision-making pieces of the launcher (scripts/app.mjs), kept apart so they can be tested without starting anything.
import { readdirSync, statSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import { join } from "node:path";

export const DEFAULT_PORT = 3000;

/**
 * The port the app is served on: 3000 unless D2C_PORT says otherwise. An installed app is tied to its address, so the address
 * should not wander from one start to the next.
 * @param {Record<string, string | undefined>} env
 */
export function appPort(env) {
  const raw = (env.D2C_PORT ?? "").trim();
  if (raw === "") return DEFAULT_PORT;
  const port = Number(raw);
  if (!/^\d+$/.test(raw) || port < 1024 || port > 65535) throw new Error(`D2C_PORT must be a whole number from 1024 to 65535 (it is "${raw}").`);
  return port;
}

/** What the browser opens. The server itself listens on this computer only (127.0.0.1), so nobody else on the network can reach it. */
export const appUrl = (port) => `http://localhost:${port}`;
export const healthUrl = (port) => `http://127.0.0.1:${port}/api/health`;

/**
 * The newest "last changed" time among the given files and folders (folders are searched all the way down). A build made before
 * that moment is out of date.
 * @param {string[]} paths
 * @param {{ skip?: Set<string>, ignore?: (name: string) => boolean }} [options] names of folders to leave out, and files to ignore
 */
export function newestModified(paths, { skip = new Set(["node_modules", ".next", ".git"]), ignore = () => false } = {}) {
  let newest = 0;
  const visit = (path, name) => {
    let info;
    try {
      info = statSync(path);
    } catch {
      return; // a listed path that isn't there (an optional file)
    }
    if (info.isDirectory()) {
      if (skip.has(name)) return;
      for (const entry of readdirSync(path)) visit(join(path, entry), entry);
    } else if (!ignore(name)) {
      newest = Math.max(newest, info.mtimeMs);
    }
  };
  for (const path of paths) visit(path, path.split(/[\\/]/).pop() ?? path);
  return newest;
}

/**
 * Whether the app must be built before it is started: it never was, or something it is made from changed since.
 * @param {number | null} builtAt when the last build finished (null: no build)
 * @param {number} newestSource when the newest source file last changed
 */
export const needsBuild = (builtAt, newestSource) => builtAt === null || newestSource > builtAt;

/** Database updates (migrations) that are in the code but not yet applied to the database, oldest first. */
export function pendingMigrations(applied, onDisk) {
  const done = new Set(applied);
  return onDisk.filter((name) => !done.has(name)).sort();
}

/** Where Chrome and Edge live on Windows, best choice first: an app window is opened in the first one that exists. */
export function browserCandidates(env) {
  const roots = [env.ProgramFiles, env["ProgramFiles(x86)"], env.LOCALAPPDATA].filter(Boolean);
  return [
    ...roots.map((root) => join(root, "Google", "Chrome", "Application", "chrome.exe")),
    ...roots.map((root) => join(root, "Microsoft", "Edge", "Application", "msedge.exe")),
  ];
}

export const findBrowser = (env, exists) => browserCandidates(env).find((path) => exists(path)) ?? null;

/** The folder holding Postgres's programs (psql, pg_dump...), or "" to find them on the PATH. */
export function postgresBinDir(env, exists) {
  if (env.PG_BIN) return env.PG_BIN;
  for (const version of [18, 17, 16, 15]) {
    const dir = `C:\\Program Files\\PostgreSQL\\${version}\\bin`;
    if (exists(dir)) return dir;
  }
  return "";
}

/** A file name safe on every system for "now", e.g. 2026-11-13-1104. */
export function stamp(date) {
  const two = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}-${two(date.getHours())}${two(date.getMinutes())}`;
}

/** Whether something accepts connections on the port: the database being up, or another program using the app's port. */
export function accepts(host, port, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    socket.setTimeout(timeoutMs, () => socket.destroy());
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
    socket.once("close", () => resolve(false));
  });
}

/**
 * Asks the app whether it is up and can reach its database. (Plain http rather than fetch: it leaves no connection pool behind
 * for the launcher to wait on, or trip over, when it exits.)
 * @param {number} port
 * @param {number} [timeoutMs] how long to wait for the answer
 * @returns {Promise<{ reachable: boolean, ok: boolean, mode?: string }>}
 */
export function askHealth(port, timeoutMs = 3000) {
  return new Promise((resolve) => {
    const request = http.get(healthUrl(port), { agent: false, timeout: timeoutMs, headers: { Connection: "close" } }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => (body += chunk));
      response.on("end", () => {
        let parsed = {};
        try {
          parsed = JSON.parse(body);
        } catch {
          // not our app's answer
        }
        resolve({ reachable: true, ok: response.statusCode === 200 && parsed.ok === true, mode: typeof parsed.mode === "string" ? parsed.mode : undefined });
      });
      response.on("error", () => resolve({ reachable: true, ok: false }));
    });
    request.on("timeout", () => request.destroy());
    request.on("error", () => resolve({ reachable: false, ok: false }));
  });
}
