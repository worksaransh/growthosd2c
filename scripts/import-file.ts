// Imports one report file through the app's own import pipeline (the same checks, duplicate handling and exact undo as an upload on the Import screen), for a
// brand, from the command line. The app's background worker does the checking and the loading, so the app has to be running.
//
//   npm run import-file -- --brand "Luxor parker" --source meta_ads --report campaign_performance --file "C:\path\report.csv"          (check only: nothing is kept)
//   npm run import-file -- --brand "Luxor parker" --source meta_ads --report campaign_performance --file "C:\path\report.csv" --yes     (check, then import)
//
// Add --as someone@example.com to record a different person as the uploader (default: the first person with a role that can manage accounts in that brand).
// Undo an import from Import History on the Import screen, exactly as for an uploaded file.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { db } from "@/lib/db";
import { buildPreview } from "@/lib/imports/preview";
import { businessTimeZone, cancelImport, completeUpload, confirmImport, requestValidation, startImport } from "@/lib/imports/service";
import { resolveStoredPath, storedPathFor } from "@/lib/imports/storage";
import type { ImportSummary } from "@/lib/imports/types";
import { waitForWorker } from "@/lib/connections/runner";

const args = process.argv.slice(2);
const opt = (name: string) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : undefined;
};
const yes = args.includes("--yes");

async function main(): Promise<number> {
  const [brandName, source, reportType, file] = [opt("brand"), opt("source"), opt("report"), opt("file")];
  if (!brandName || !source || !reportType || !file) {
    console.error('Usage: npm run import-file -- --brand "<brand name>" --source <source> --report <report type> --file <path> [--yes] [--as <email>]');
    return 1;
  }
  const ext = path.extname(file).slice(1).toLowerCase();
  if (!["csv", "tsv", "txt", "xlsx"].includes(ext)) {
    console.error("Only .csv, .tsv, .txt and .xlsx files can be imported.");
    return 1;
  }
  const business = await db.business.findFirst({ where: { name: { equals: brandName, mode: "insensitive" } } });
  if (!business) {
    console.error(`No brand named "${brandName}".`);
    return 1;
  }
  const asEmail = opt("as");
  const uploader = await db.user.findFirst({
    where: { ...(asEmail ? { email: { equals: asEmail, mode: "insensitive" } } : {}), isActive: true, memberships: { some: { businessId: business.id, isActive: true } } },
    orderBy: { createdAt: "asc" },
  });
  if (!uploader) {
    console.error("No active person in that brand to record as the uploader.");
    return 1;
  }

  const bytes = readFileSync(file);
  const row = await startImport({ businessId: business.id, userId: uploader.id, source, reportType, fileName: path.basename(file), fileSize: statSync(file).size });
  try {
    const storagePath = storedPathFor(business.id, row.id, ext as "csv" | "xlsx");
    const absolute = resolveStoredPath(storagePath);
    mkdirSync(path.dirname(absolute), { recursive: true });
    writeFileSync(absolute, bytes);
    const preview = await buildPreview({ path: absolute, ext: ext as "csv" | "xlsx" }, { timeZone: await businessTimeZone(business.id) });
    await completeUpload(business.id, row.id, { storagePath, checksum: createHash("sha256").update(bytes).digest("hex"), size: bytes.length, preview });

    await requestValidation(business.id, row.id, uploader.id);
    await waitForWorker(row.id, "validate");
    const reviewed = await db.import.findUniqueOrThrow({ where: { id: row.id }, select: { status: true, summary: true, errorMessage: true } });
    if (reviewed.status !== "ready") throw new Error(`The importer couldn't check the file: ${reviewed.errorMessage ?? reviewed.status}.`);
    const s = reviewed.summary as unknown as ImportSummary;
    console.log(`Checked ${s.totalRows} rows for ${business.name}: ${s.validRows} can be imported, ${s.invalidRows} cannot${s.duplicateRows ? `, ${s.duplicateRows} duplicate` : ""}.`);
    for (const issue of s.issues ?? []) console.log(`  ${issue.severity}: ${issue.code}${issue.field ? ` (${issue.field})` : ""} ${issue.count ?? ""} ${issue.examples?.[0]?.message ?? ""}`.trimEnd());
    if (!yes || s.validRows === 0) {
      await cancelImport(business.id, row.id, uploader.id);
      console.log(yes ? "Nothing to import." : "Check only: nothing was imported. Add --yes to import it.");
      return s.validRows === 0 ? 1 : 0;
    }
    await confirmImport(business.id, row.id, uploader.id, { strategy: "update_existing", saveMapping: false });
    await waitForWorker(row.id, "import");
    const done = await db.import.findUniqueOrThrow({ where: { id: row.id }, select: { status: true, summary: true, errorMessage: true } });
    if (done.status !== "complete") throw new Error(`The import didn't finish: ${done.errorMessage ?? done.status}.`);
    const imported = (done.summary as unknown as { imported?: { created: number; updated: number; skipped: number } }).imported;
    console.log(`Imported: ${imported?.created ?? 0} new, ${imported?.updated ?? 0} updated, ${imported?.skipped ?? 0} skipped. Import id ${row.id} (undo it from Import History).`);
    return 0;
  } catch (error) {
    await cancelImport(business.id, row.id, uploader.id).catch(() => undefined);
    console.error(error instanceof Error ? error.message : error);
    return 1;
  }
}

void main().then(async (code) => {
  await db.$disconnect();
  process.exit(code);
});
