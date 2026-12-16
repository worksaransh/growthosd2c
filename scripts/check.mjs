// One command that says whether the code is fit to keep: the same gate CI runs (.github/workflows/ci.yml).
//
//   npm run check            lint, type check, unit tests            (about a minute; touches nothing but files)
//   npm run check -- --db    also the database tests, in the throwaway `<database>_test` database (the database server must be up)
//   npm run check -- --build also `next build`. It writes to .next, which the installed app runs from: stop the app first (npm run app:stop)
//
// Every step runs even when an earlier one fails, so one run lists everything that is wrong. The exit code is 0 only when all of them passed.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Run from the project's folder whatever the current one is, and call each tool by its own file (packages hide their bin paths from `require.resolve`).
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);
const args = new Set(process.argv.slice(2));
const withDb = args.has("--db");
const withBuild = args.has("--build");
const envFile = existsSync(".env") ? ["--env-file=.env"] : [];

const bin = (pkg, file) => join(root, "node_modules", pkg, file);
const steps = [
  { name: "Lint", run: [process.execPath, bin("eslint", "bin/eslint.js")] },
  { name: "Type check", run: [process.execPath, bin("typescript", "bin/tsc"), "--noEmit"] },
  { name: "Unit tests", run: [process.execPath, bin("vitest", "vitest.mjs"), "run"] },
  ...(withDb ? [{ name: "Database tests", run: [process.execPath, ...envFile, bin("vitest", "vitest.mjs"), "run", "--config", "vitest.db.config.mts"] }] : []),
  ...(withBuild ? [{ name: "Production build", run: [process.execPath, ...envFile, bin("next", "dist/bin/next"), "build"] }] : []),
];

const results = [];
for (const step of steps) {
  console.log(`\n── ${step.name} ${"─".repeat(Math.max(2, 60 - step.name.length))}`);
  const started = Date.now();
  const outcome = spawnSync(step.run[0], step.run.slice(1), { stdio: "inherit" });
  results.push({ name: step.name, ok: outcome.status === 0, seconds: ((Date.now() - started) / 1000).toFixed(0) });
}

console.log("\n── Result ────────────────────────────────────────────────────────");
for (const result of results) console.log(`  ${result.ok ? "passed" : "FAILED"}  ${result.name} (${result.seconds}s)`);
if (!withDb) console.log("  (database tests not run: add --db)");
const failed = results.filter((result) => !result.ok);
console.log(failed.length === 0 ? "\nAll checks passed." : `\n${failed.length} check${failed.length === 1 ? "" : "s"} failed: ${failed.map((result) => result.name).join(", ")}.`);
process.exit(failed.length === 0 ? 0 : 1);
