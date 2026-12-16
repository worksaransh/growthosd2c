// The launcher: starts everything the app needs and opens its window, so the app can be run at any time without a terminal.
// The desktop shortcut runs this (see scripts/make-shortcuts.ps1).
//
//   npm run app           start what isn't running (database, app, import worker), then open the app's window
//   npm run app:stop      stop the app and the database (--keep-db leaves the database running)
//   npm run app:status    what is running, and where its logs are
//
// It runs the finished ("production") build of the app: quicker and steadier than `npm run dev`, which stays the way to work on
// the code. The build is made at the first start and again whenever the code has changed since. Database updates that came with
// new code are applied at start, after a backup of the data. Everything runs in the background, with no window of its own.
//
// Options: --no-open (don't open a window), --pause (for the shortcut: keep the window open on an error, close it soon after
// success), --keep-db (with stop). Settings: D2C_PORT (default 3000; an installed app is tied to its address).
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import {
  accepts,
  appPort,
  appUrl,
  askHealth,
  findBrowser,
  needsBuild,
  newestModified,
  pendingMigrations,
  postgresBinDir,
  stamp,
} from "./launcher-helpers.mjs";

const require = createRequire(import.meta.url);
const isWindows = process.platform === "win32";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);

// This computer only, unless D2C_LAN=1 is set: then every network card, so a phone or another PC on the same Wi-Fi can open it
// (and the Windows firewall decides who may; allow it for Private networks only).
const HOST = process.env.D2C_LAN === "1" ? "0.0.0.0" : "127.0.0.1";
// The development server (`npm run dev`) builds a page the first time it is asked for it, which can take most of a minute.
const SLOW_ANSWER_MS = 60_000;

/**
 * Whether the app is up. A quick question first; if nothing answers in time but something IS listening on the port, it is asked once more
 * with patience, so a development server still building its answer isn't mistaken for another program.
 */
async function appHealth(port) {
  const quick = await askHealth(port);
  if (quick.ok || !(quick.reachable || (await accepts(HOST, port)))) return { ...quick, portBusy: false };
  const patient = await askHealth(port, SLOW_ANSWER_MS);
  return { ...patient, portBusy: !patient.ok };
}
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const WAIT_FOR_APP_MS = 120_000;
const MAX_LOG_BYTES = 5 * 1024 * 1024;

// Where the app's own files live while it runs (next to the database's, which local-db.mjs keeps under the same folder).
const dataHome = isWindows ? process.env.LOCALAPPDATA ?? join(os.homedir(), "AppData", "Local") : join(os.homedir(), ".local", "share");
const stateDir = process.env.D2C_STATE_DIR ?? join(dataHome, "d2c-growth", "app");
const stateFile = join(stateDir, "running.json");
const logFile = join(stateDir, "app.log");

// What a build is made from. A build older than the newest of these is out of date.
const SOURCE_PATHS = ["app", "components", "features", "lib", "public", "prisma/schema.prisma", "prisma/migrations", "next.config.ts", "proxy.ts", "auth.ts", "package.json", "package-lock.json", "tsconfig.json", "postcss.config.mjs"];

const args = process.argv.slice(2);
const command = args.find((arg) => !arg.startsWith("--")) ?? "start";
const flags = new Set(args.filter((arg) => arg.startsWith("--")));

const say = (message = "") => console.log(message);
const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));

function pause() {
  if (!flags.has("--pause") || !process.stdin.isTTY) return Promise.resolve();
  say("\nPress Enter to close this window.");
  return new Promise((resolveKey) => {
    process.stdin.resume();
    process.stdin.once("data", resolveKey);
  });
}

function run(file, fileArgs, options = {}) {
  return spawnSync(file, fileArgs, { stdio: "inherit", env: process.env, ...options });
}

function readState() {
  try {
    return JSON.parse(readFileSync(stateFile, "utf8"));
  } catch {
    return null;
  }
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function killTree(pid) {
  // On Windows a program's own children outlive it unless the whole tree is taken down.
  if (isWindows) spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" });
  else {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      // already gone
    }
  }
}

function databaseTarget() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL isn't set. Copy .env.example to .env and fill it in.");
  const url = new URL(process.env.DATABASE_URL);
  return { url, host: url.hostname, port: Number(url.port || 5432) };
}

async function ensureDatabase() {
  const { host, port } = databaseTarget();
  if (await accepts(host, port)) return say(`  [ok] database is running (port ${port})`);
  if (!LOCAL_HOSTS.has(host)) throw new Error(`The database at ${host}:${port} isn't reachable.`);
  say("  starting the database...");
  const started = run(process.execPath, ["scripts/local-db.mjs", "start"]);
  if (started.status !== 0) throw new Error("The database didn't start (see above).");
  say("  [ok] database started");
}

function migrationFolders() {
  const dir = join(root, "prisma", "migrations");
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

/** Applies database updates that came with new code, after taking a copy of the data (so an update can always be undone). */
async function applyDatabaseUpdates() {
  const { url } = databaseTarget();
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  let applied = [];
  try {
    const table = await client.query("SELECT to_regclass('public._prisma_migrations') AS name");
    if (table.rows[0].name) {
      const rows = await client.query("SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL");
      applied = rows.rows.map((row) => row.migration_name);
    }
  } finally {
    await client.end();
  }

  const pending = pendingMigrations(applied, migrationFolders());
  if (pending.length === 0) return say("  [ok] database is up to date");

  say(`  ${pending.length} database update(s) to apply.`);
  if (applied.length > 0) {
    // A database that already holds data is copied first; a brand-new one has nothing to lose.
    const dir = join(root, "uploads", "backups");
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `${url.pathname.slice(1)}-before-updates-${stamp(new Date())}.sql`);
    const bin = postgresBinDir(process.env, existsSync);
    const dump = join(bin, isWindows ? "pg_dump.exe" : "pg_dump");
    say("  copying the data first...");
    const copy = spawnSync(bin ? dump : "pg_dump", ["-h", url.hostname, "-p", url.port || "5432", "-U", decodeURIComponent(url.username), "-f", file, url.pathname.slice(1)], {
      stdio: "inherit",
      env: { ...process.env, PGPASSWORD: decodeURIComponent(url.password) },
    });
    if (copy.status !== 0) throw new Error("Couldn't copy the data before updating it, so nothing was changed.");
    say(`  [ok] copy saved: ${file}`);
  }
  const migrated = run(process.execPath, [require.resolve("prisma/build/index.js"), "migrate", "deploy"]);
  if (migrated.status !== 0) throw new Error("The database update failed (see above). The data copy above is untouched.");
  say("  [ok] database updated");
}

function buildIfNeeded() {
  const buildId = join(root, ".next", "BUILD_ID");
  const builtAt = existsSync(buildId) ? statSync(buildId).mtimeMs : null;
  const newest = newestModified(
    SOURCE_PATHS.map((path) => join(root, path)),
    { ignore: (name) => name.endsWith(".test.ts") || name.endsWith(".test.tsx") },
  );
  if (!needsBuild(builtAt, newest)) return say("  [ok] app is built");
  say(builtAt === null ? "  first start: building the app (this takes a minute or two, once)..." : "  the code changed: rebuilding the app (a minute or two)...");
  const built = run(process.execPath, [require.resolve("next/dist/bin/next"), "build"]);
  if (built.status !== 0) throw new Error("The build failed (see above).");
  say("  [ok] app built");
}

function startBackground() {
  mkdirSync(stateDir, { recursive: true });
  try {
    if (statSync(logFile).size > MAX_LOG_BYTES) renameSync(logFile, `${logFile}.previous`);
  } catch {
    // no log yet
  }
  const log = openSync(logFile, "a");
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), "serve"], {
    cwd: root,
    env: process.env,
    detached: true,
    stdio: ["ignore", log, log],
    windowsHide: true,
  });
  child.unref();
  closeSync(log);
}

function logTail(lines = 12) {
  try {
    return readFileSync(logFile, "utf8").trimEnd().split(/\r?\n/).slice(-lines).join("\n");
  } catch {
    return "(no log yet)";
  }
}

async function waitUntilUp(port) {
  for (let waited = 0; waited < WAIT_FOR_APP_MS; waited += 500) {
    if ((await askHealth(port)).ok) return;
    const state = readState();
    if (waited > 3000 && (!state || !alive(state.pid))) break; // the background program ended: no point waiting
    await sleep(500);
  }
  throw new Error(`The app didn't start. The last lines of its log (${logFile}):\n\n${logTail()}`);
}

function openWindow(url) {
  const browser = findBrowser(process.env, existsSync);
  // `--app` opens it as a window of its own (no tabs, no address bar), the same look as the installed app.
  if (browser) spawn(browser, [`--app=${url}`], { detached: true, stdio: "ignore" }).unref();
  else if (isWindows) spawn("cmd.exe", ["/c", "start", "", url], { detached: true, stdio: "ignore", windowsHide: true }).unref();
  else say(`  Open ${url} in a browser.`);
}

async function start() {
  const port = appPort(process.env);
  const url = appUrl(port);
  say("D2C Command Center");
  say("");
  say("1. Database");
  await ensureDatabase();

  say("2. App");
  const health = await appHealth(port);
  if (health.ok) {
    say(`  [ok] already running${health.mode === "development" ? " (development mode)" : ""}`);
  } else {
    if (health.portBusy) {
      throw new Error(`Port ${port} is in use by something else, so the app can't start there. Close that program, or set D2C_PORT to another port (the installed app is tied to port ${port}).`);
    }
    await applyDatabaseUpdates();
    buildIfNeeded();
    say("  starting the app...");
    startBackground();
    await waitUntilUp(port);
    say("  [ok] app is running");
  }

  if (!flags.has("--no-open")) {
    say("3. Window");
    openWindow(url);
  }
  say("");
  say(`Ready: ${url}`);
  if (flags.has("--pause")) await sleep(2500);
}

/** The long-running background program: the app and the import worker, restarted if the worker stops. Started by `start`. */
async function serve() {
  const port = appPort(process.env);
  mkdirSync(stateDir, { recursive: true });
  const stamped = (message) => console.log(`[${new Date().toISOString()}] ${message}`);
  const children = new Set();
  let stopping = false;

  const shutDown = (code) => {
    if (stopping) return;
    stopping = true;
    for (const child of children) killTree(child.pid);
    rmSync(stateFile, { force: true });
    process.exit(code);
  };

  function launch(name, entry, entryArgs, { restart }) {
    const child = spawn(process.execPath, [entry, ...entryArgs], {
      // The worker watches this id so it doesn't linger if this program is killed without a chance to clean up.
      env: { ...process.env, NODE_ENV: "production", D2C_PARENT_PID: String(process.pid) },
      stdio: ["ignore", "inherit", "inherit"],
      windowsHide: true,
    });
    children.add(child);
    child.on("exit", (code, signal) => {
      children.delete(child);
      if (stopping) return;
      stamped(`${name} stopped (${signal ?? `exit code ${code}`})`);
      if (restart) setTimeout(() => !stopping && launch(name, entry, entryArgs, { restart }), 2000);
      else shutDown(code ?? 1);
    });
  }

  process.on("SIGINT", () => shutDown(0));
  process.on("SIGTERM", () => shutDown(0));
  writeFileSync(stateFile, JSON.stringify({ pid: process.pid, port, startedAt: new Date().toISOString() }));
  stamped(`starting on port ${port}`);
  launch("worker", require.resolve("tsx/cli"), ["scripts/worker.ts"], { restart: true });
  launch("web", require.resolve("next/dist/bin/next"), ["start", "-p", String(port), "-H", HOST], { restart: false });
  await new Promise(() => {}); // runs until stopped
}

async function stop() {
  const state = readState();
  if (state && alive(state.pid)) {
    killTree(state.pid);
    say("App stopped.");
  } else {
    say("The app wasn't running from the launcher. (If it was started with `npm run dev`, close that terminal.)");
  }
  rmSync(stateFile, { force: true });
  if (flags.has("--keep-db")) return say("Database left running.");
  const stopped = run(process.execPath, ["scripts/local-db.mjs", "stop"]);
  if (stopped.status !== 0) throw new Error("The database didn't stop (see above).");
  if (flags.has("--pause")) await sleep(2000);
}

async function status() {
  const port = appPort(process.env);
  const { host, port: dbPort } = databaseTarget();
  const health = await appHealth(port);
  const state = readState();
  say(`Database: ${(await accepts(host, dbPort)) ? "running" : "NOT running"} (port ${dbPort})`);
  say(`App:      ${health.ok ? `running (${health.mode ?? "?"} mode) at ${appUrl(port)}` : health.reachable ? "answering, but it can't reach the database" : health.portBusy ? `NOT running (something else is using port ${port})` : "NOT running"}`);
  if (state) say(`Started by the launcher: ${state.startedAt} (process ${state.pid}${alive(state.pid) ? "" : ", no longer running"})`);
  say(`Log: ${logFile}`);
}

const commands = { start, serve, stop, status };
if (!commands[command]) {
  console.error("Usage: node scripts/app.mjs <start|stop|status> [--no-open] [--pause] [--keep-db]");
  process.exit(1);
}
try {
  await commands[command]();
  if (command !== "serve") {
    // Let the handles close by themselves (a forced exit while one is closing makes Node on Windows print an assertion); the timer is only a backstop.
    process.exitCode = 0;
    setTimeout(() => process.exit(0), 1500).unref();
  }
} catch (error) {
  console.error(`\n[!] ${error.message}`);
  if (command === "serve") appendFileSync(logFile, `${error.stack}\n`);
  await pause();
  process.exit(1);
}
