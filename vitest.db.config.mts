import "dotenv/config";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * The database the tests use: the development database's name plus "_test" on the same server (or TEST_DATABASE_URL).
 * Not the development one itself: its importer worker would grab the tests' queued imports, and a test run shouldn't
 * leave anything next to real data. tests/db/global-setup.ts creates and migrates it on the first run.
 */
function testDatabaseUrl(): string {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set, so there is no server to make a test database on. Run via npm, which loads .env.");
  const url = new URL(process.env.DATABASE_URL);
  const name = url.pathname.slice(1);
  url.pathname = `/${name.endsWith("_test") ? name : `${name}_test`}`;
  return url.toString();
}

// The database-backed tests: they import real files through the real pipeline into a throwaway business and compare
// the results with figures worked out independently. Run with `npm run test:db` (the database server has to be up:
// `npm run db:start`). They can run while the dev server is up and never touch real data.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL(".", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["**/*.db.test.ts"],
    exclude: ["node_modules/**", ".next/**", "generated/**"],
    env: { DATABASE_URL: testDatabaseUrl() },
    globalSetup: ["./tests/db/global-setup.ts"],
    setupFiles: ["dotenv/config"], // for the other settings in .env; it never overrides the DATABASE_URL above
    fileParallelism: false,
    testTimeout: 180_000,
    hookTimeout: 180_000,
  },
});
