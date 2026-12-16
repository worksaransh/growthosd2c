// Runs once before the database-backed tests: gives them a fresh database of their own on the local server, brought up to
// date with the migrations. See ./test-database.ts for why they do not share the development database.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { Client } from "pg";
import type { TestProject } from "vitest/node";
import { assertTestDatabase, databaseName } from "./test-database";

export default async function setup(project: TestProject) {
  const target: string | undefined = project.config.env?.DATABASE_URL; // what the config pointed the tests at
  assertTestDatabase(target);
  const name = databaseName(target!);

  // Connect to the server's maintenance database to look for the test one, and create it if it isn't there.
  const maintenance = new URL(target!);
  maintenance.pathname = "/postgres";
  const client = new Client({ connectionString: maintenance.toString() });
  try {
    await client.connect();
  } catch (error) {
    throw new Error(`Can't reach the database server (${error instanceof Error ? error.message : error}). Start it with \`npm run db:start\`.`);
  }
  try {
    // Start from nothing every time: a run that crashed halfway can't leave rows behind to confuse the next one.
    // (The name was checked to be letters, digits and underscores, ending in _test.)
    await client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await client.query(`CREATE DATABASE "${name}"`);
  } finally {
    await client.end();
  }

  // Bring it up to date. The Prisma config reads DATABASE_URL, so point that at the test database for this one command.
  try {
    execFileSync(process.execPath, [path.join("node_modules", "prisma", "build", "index.js"), "migrate", "deploy", "--config", "prisma7.config.ts"], {
      env: { ...process.env, DATABASE_URL: target },
      encoding: "utf8",
      stdio: "pipe",
    });
  } catch (error) {
    const failure = error as { stdout?: string; stderr?: string; message?: string };
    throw new Error(`Migrating the test database failed:\n${failure.stdout ?? ""}${failure.stderr ?? failure.message ?? ""}`);
  }
}
