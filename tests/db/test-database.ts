// Which database the database-backed tests run against.
//
// Never the development one: the dev server's importer worker polls that database for queued imports and would pick
// up (and fight over) the ones the tests queue, and a test run shouldn't leave anything behind next to real data. So
// the tests get a database of their own on the same server: the development database's name plus "_test" (or
// whatever TEST_DATABASE_URL says), worked out in vitest.db.config.mts and created and migrated by ./global-setup.ts.

/** The database a connection string names. */
export function databaseName(connectionString: string): string {
  return decodeURIComponent(new URL(connectionString).pathname.slice(1));
}

/** Throws unless the connection string names a test database, so a mistake can never point the tests at real data. */
export function assertTestDatabase(connectionString: string | undefined): void {
  if (!connectionString) throw new Error("DATABASE_URL is not set.");
  const name = databaseName(connectionString);
  if (!/^[A-Za-z0-9_]+_test$/.test(name)) {
    throw new Error(`The database tests only run against a database whose name ends in "_test"; this one is "${name}". Run them with \`npm run test:db\`.`);
  }
}
