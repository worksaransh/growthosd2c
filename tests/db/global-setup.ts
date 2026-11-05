// Runs once before the database-backed tests: makes sure their own database exists on the local server and is up to
// date with the migrations. See ./test-database.ts for why they don't share the development database.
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
    const found = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
    if (found.rowCount === 0) {
      await client.query(`CREATE DATABASE "${name}"`); // the name was checked to be letters, digits and underscores
      console.log(`Created the test database ${name}.`);
    }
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
