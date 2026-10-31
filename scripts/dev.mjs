// One command for local development: makes sure the project's Postgres is up, then runs the import
// worker and the web app together with their output labelled. Ctrl+C stops both; the database keeps
// running (`npm run db:stop` stops it).
//
//   npm run dev       database check + worker + web app
//   npm run dev:web   the web app alone (uploads would wait in the queue with no worker to process them)
//   npm run worker    the worker alone
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import net from "node:net";
import { createInterface } from "node:readline";

const require = createRequire(import.meta.url);
const isWindows = process.platform === "win32";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

const children = new Set();
let stopping = false;

const log = (message) => console.log(`[dev] ${message}`);

function fail(message) {
  console.error(`[dev] ${message}`);
  process.exit(1);
}

function accepts(host, port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    socket.setTimeout(1500, () => socket.destroy());
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
    socket.once("close", () => resolve(false));
  });
}

async function ensureDatabase() {
  if (!process.env.DATABASE_URL) fail("DATABASE_URL isn't set. Copy .env.example to .env and fill it in.");
  const url = new URL(process.env.DATABASE_URL);
  const port = Number(url.port || 5432);

  if (await accepts(url.hostname, port)) {
    log(`database is up on port ${port}`);
    return;
  }
  if (!LOCAL_HOSTS.has(url.hostname)) fail(`The database at ${url.hostname}:${port} isn't reachable.`);

  log("starting the local database…");
  const started = spawnSync(process.execPath, ["scripts/local-db.mjs", "start"], { stdio: "inherit", env: process.env });
  if (started.status !== 0) fail("The local database didn't start (see above). You can try `npm run db:start` on its own.");
}

function killTree(child) {
  // On Windows a child's own children outlive it unless the whole tree is taken down.
  if (isWindows) spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  else child.kill("SIGTERM");
}

function shutDown(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) killTree(child);
  process.exit(code);
}

function label(name, stream, target) {
  createInterface({ input: stream }).on("line", (line) => target.write(`[${name}] ${line}\n`));
}

function launch(name, entry, args, { restart }) {
  const child = spawn(process.execPath, [entry, ...args], {
    // The worker watches this id so it doesn't linger if this launcher is killed without a chance to clean up.
    env: { ...process.env, D2C_PARENT_PID: String(process.pid) },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  children.add(child);
  label(name, child.stdout, process.stdout);
  label(name, child.stderr, process.stderr);

  child.on("exit", (code, signal) => {
    children.delete(child);
    if (stopping) return;
    log(`${name} stopped (${signal ?? `exit code ${code}`})`);
    if (restart) setTimeout(() => !stopping && launch(name, entry, args, { restart }), 2000);
    else shutDown(code ?? 1);
  });
}

process.on("SIGINT", () => shutDown(0));
process.on("SIGTERM", () => shutDown(0));

await ensureDatabase();
launch("worker", require.resolve("tsx/cli"), ["scripts/worker.ts"], { restart: true });
launch("web", require.resolve("next/dist/bin/next"), ["dev"], { restart: false });
