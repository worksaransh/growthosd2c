// Manages an isolated, project-owned PostgreSQL cluster for local development, for machines
// without Docker. It never touches any other Postgres install or service on the machine: it
// only borrows the installed binaries (initdb/pg_ctl/psql) to run a separate cluster in its own
// data directory, on the port from DATABASE_URL.
//
//   npm run db:start | db:stop | db:status
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, renameSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import { dirname, join } from "node:path";

const isWindows = process.platform === "win32";

function pgBinDir() {
  if (process.env.PG_BIN) return process.env.PG_BIN;
  if (isWindows) {
    for (const version of [18, 17, 16, 15]) {
      const dir = `C:\\Program Files\\PostgreSQL\\${version}\\bin`;
      if (existsSync(dir)) return dir;
    }
  }
  return "";
}

function exe(name) {
  const dir = pgBinDir();
  const file = isWindows ? `${name}.exe` : name;
  return dir ? join(dir, file) : file;
}

function parseDatabaseUrl() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set (run via npm, which loads .env).");
  const url = new URL(process.env.DATABASE_URL);
  if (!["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new Error(`DATABASE_URL points at ${url.hostname}; this script only manages a local cluster.`);
  }
  const database = url.pathname.slice(1);
  if (!/^[A-Za-z0-9_]+$/.test(database)) throw new Error(`Unsupported database name: ${database}`);
  return {
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    port: url.port || "5432",
    database,
  };
}

const cfg = parseDatabaseUrl();
const dataDir =
  process.env.D2C_PGDATA ??
  (isWindows
    ? join(process.env.LOCALAPPDATA, "d2c-growth", "postgres", "data")
    : join(os.homedir(), ".local", "share", "d2c-growth", "postgres", "data"));
const logFile = join(dirname(dataDir), "server.log");

function run(command, args, env = process.env) {
  const result = spawnSync(command, args, { env, encoding: "utf8" });
  if (result.error) throw result.error;
  return result;
}

function mustSucceed(result, what) {
  if (result.status !== 0) throw new Error(`${what} failed:\n${result.stderr || result.stdout}`);
  return result;
}

const isReady = () => run(exe("pg_isready"), ["-h", "localhost", "-p", cfg.port]).status === 0;

function init() {
  if (existsSync(join(dataDir, "PG_VERSION"))) return;
  mkdirSync(dirname(dataDir), { recursive: true });
  const pwFile = join(os.tmpdir(), `d2c-pgpw-${process.pid}`);
  writeFileSync(pwFile, cfg.password, { mode: 0o600 });
  try {
    mustSucceed(
      run(exe("initdb"), ["-D", dataDir, "-U", cfg.user, `--pwfile=${pwFile}`, "-A", "scram-sha-256", "-E", "UTF8", "--no-instructions"]),
      "initdb",
    );
  } finally {
    rmSync(pwFile, { force: true });
  }
  appendFileSync(
    join(dataDir, "postgresql.conf"),
    `\n# d2c-growth local dev overrides\nport = ${cfg.port}\nlisten_addresses = 'localhost'\n`,
  );
  console.log(`Initialized new local cluster at ${dataDir}`);
}

function ensureDatabase() {
  const env = { ...process.env, PGPASSWORD: cfg.password };
  const base = ["-h", "localhost", "-p", cfg.port, "-U", cfg.user, "-d", "postgres"];
  const exists = mustSucceed(
    run(exe("psql"), [...base, "-tAc", `SELECT 1 FROM pg_database WHERE datname='${cfg.database}'`], env),
    "database lookup",
  );
  if (exists.stdout.trim() !== "1") {
    mustSucceed(run(exe("psql"), [...base, "-c", `CREATE DATABASE "${cfg.database}"`], env), "create database");
    console.log(`Created database ${cfg.database}`);
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Starts the server so that it has no window to close and doesn't die with this terminal. On Windows that is
 * harder than it sounds: `pg_ctl start` opens a visible console for the server, and a plain detached child still gets
 * windows of its own (Windows Terminal adopts every console process); closing one, or pressing Ctrl+C in it, kills the
 * database. PowerShell's `Start-Process -WindowStyle Hidden` gives it a console nobody can see, outside this process's
 * job, so it keeps running after this script and the terminal are gone. `pg_ctl stop` still works on it.
 */
function launchServer() {
  try {
    renameSync(logFile, `${logFile}.previous`); // keep the last run's log: it is the evidence if the server died
  } catch {
    // no earlier log
  }

  if (!isWindows) {
    const log = openSync(logFile, "a");
    spawn(exe("postgres"), ["-D", dataDir], { stdio: ["ignore", log, log], detached: true }).unref();
    closeSync(log);
    return;
  }

  const quote = (text) => `'${text.replace(/'/g, "''")}'`;
  const command = [
    "Start-Process",
    `-FilePath ${quote(exe("postgres"))}`,
    `-ArgumentList '-D','\"${dataDir}\"'`,
    "-WindowStyle Hidden",
    `-RedirectStandardError ${quote(logFile)}`,
    `-RedirectStandardOutput ${quote(`${logFile}.out`)}`,
  ].join(" ");
  // No pipes: output captured through a pipe would keep this call waiting for as long as the server it started holds the pipe open, i.e. for ever.
  const launched = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", command], { stdio: "ignore", env: process.env });
  if (launched.error || launched.status !== 0) throw new Error(`Starting Postgres failed. See ${logFile}`);
}

async function start() {
  init();
  if (isReady()) {
    console.log(`Postgres already running on port ${cfg.port}.`);
  } else {
    launchServer();
    for (let waited = 0; !isReady() && waited < 30_000; waited += 500) await sleep(500);
    if (!isReady()) throw new Error(`Postgres did not become ready. See ${logFile}`);
    console.log(`Postgres started on port ${cfg.port}.`);
  }
  ensureDatabase();
}

function stop() {
  if (!existsSync(join(dataDir, "PG_VERSION"))) return console.log("No local cluster initialized.");
  const result = run(exe("pg_ctl"), ["stop", "-D", dataDir, "-m", "fast"]);
  console.log(result.status === 0 ? "Postgres stopped." : "Postgres was not running.");
}

function status() {
  console.log(isReady() ? `Postgres is accepting connections on port ${cfg.port}.` : `Postgres is NOT running on port ${cfg.port}.`);
  console.log(`Data directory: ${dataDir}`);
}

const commands = { start, stop, status, init };
const command = commands[process.argv[2]];
if (!command) {
  console.error("Usage: node scripts/local-db.mjs <start|stop|status|init>");
  process.exit(1);
}
Promise.resolve(command()).catch((error) => {
  console.error(error.message);
  process.exit(1);
});
