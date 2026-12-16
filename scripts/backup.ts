// Backups from a terminal.
//
//   npm run backup                          back up now: copy, restore the copy into a scratch database, compare, prune old copies
//   npm run backup:list                     what is in the backup folder, and whether each copy was proven restorable
//   npm run backup:restore -- latest --into d2c_growth_restored
//                                           restore the newest verified copy into a NEW database (never over an existing one)
//   npm run backup:restore -- <file> --replace-live --yes
//                                           put a copy in place of the live database (the old one is kept, renamed): stop the app first
import "dotenv/config";
import path from "node:path";
import { backupNow, defaultBackupDir, listBackups, restoreBackup } from "@/lib/backup/run";

const [command = "run", ...rest] = process.argv.slice(2);
const flag = (name: string) => rest.includes(`--${name}`);
const value = (name: string) => {
  const at = rest.indexOf(`--${name}`);
  return at >= 0 ? rest[at + 1] : undefined;
};
const kb = (bytes: number) => `${Math.round(bytes / 1024).toLocaleString("en-IN")} KB`;

async function main(): Promise<number> {
  const dir = defaultBackupDir();
  if (command === "list") {
    const records = listBackups(dir);
    console.log(`Folder: ${dir}`);
    if (records.length === 0) console.log("No backups yet. Run: npm run backup");
    for (const record of records) console.log(`${record.verified ? "verified  " : "UNVERIFIED"}  ${record.name}  ${kb(record.sizeBytes).padStart(10)}  ${record.tables} tables, ${record.rows} rows  ${record.problems[0] ?? ""}`);
    return 0;
  }
  if (command === "restore") {
    const target = rest.find((entry, index) => !entry.startsWith("--") && rest[index - 1] !== "--into");
    const file = target === "latest" || target === undefined ? listBackups(dir).find((record) => record.verified)?.name : target;
    if (!file) {
      console.error("There is no verified backup to restore. Run: npm run backup");
      return 1;
    }
    const full = path.isAbsolute(file) ? file : path.join(dir, file);
    if (flag("replace-live") && !flag("yes")) {
      console.error("--replace-live puts this copy in place of the live database. The old database is kept (renamed), but the app must be stopped first. Add --yes to go ahead.");
      return 1;
    }
    console.log(`Restoring ${full} ...`);
    const result = await restoreBackup(full, { into: value("into"), replaceLive: flag("replace-live") });
    if (!result.ok) {
      console.error(`Not restored: ${result.message}`);
      return 1;
    }
    console.log(`Restored into the database "${result.database}": ${result.tables} tables, ${result.rows} rows.`);
    if (result.keptOldAs) console.log(`The database that was there is kept as "${result.keptOldAs}". Start the app again (npm run app) and check it, then drop the old one when you are sure.`);
    else console.log(`To use it, change the database name at the end of DATABASE_URL in .env to "${result.database}" and start the app (npm run app). Nothing else was touched.`);
    return 0;
  }
  console.log("Backing up (this makes a copy, restores it into a scratch database and compares every table)...");
  const result = await backupNow({ log: (message) => console.log(`  ${message}`) });
  if (!result.ok) {
    console.error(`Backup failed at "${result.step}": ${result.message}`);
    return 1;
  }
  console.log(`Done: ${path.join(dir, result.record.name)} (${kb(result.record.sizeBytes)}), verified.`);
  if (result.removed.length > 0) console.log(`Removed ${result.removed.length} older copy(ies) beyond the retention settings: ${result.removed.join(", ")}`);
  return 0;
}

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
